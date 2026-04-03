import { TransferOrchestrator, metrics } from '@cacti-bridge/core';
import { TransferRepository } from '@cacti-bridge/persistence';
import { TransferStatus, TERMINAL_STATUSES } from '@cacti-bridge/types';
import { getConfig } from '@cacti-bridge/config';
import { createLogger } from '@cacti-bridge/logger';

const logger = createLogger('relay:worker');

export class RelayWorker {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private tickInProgress = false;

  constructor(
    private readonly orchestrator: TransferOrchestrator,
    private readonly transferRepo: TransferRepository,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    logger.info('Relay worker started');
    this.scheduleTick();
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    logger.info('Relay worker stopped');
  }

  isRunning(): boolean {
    return this.running;
  }

  async tick(): Promise<void> {
    if (this.tickInProgress) {
      logger.debug('Tick already in progress, skipping');
      return;
    }

    this.tickInProgress = true;
    const config = getConfig();

    try {
      const pending = this.transferRepo.findPending();
      const failed = this.transferRepo.findByStatus(TransferStatus.FAILED);
      const retryable = failed.filter((t) => t.retryCount < config.RELAY_MAX_RETRIES);

      if (pending.length === 0 && retryable.length === 0) {
        logger.debug('No pending transfers');
        return;
      }

      logger.info({ pending: pending.length, retryable: retryable.length }, 'Processing pending transfers');
      metrics.activeTransfers.set(pending.length + retryable.length);

      for (const transfer of retryable) {
        logger.warn(
          { transferId: transfer.id, retryCount: transfer.retryCount },
          'Retrying failed transfer',
        );
        await this.retryWithDelay(transfer.id, config.RELAY_RETRY_DELAY_MS);
      }

      for (const transfer of pending) {
        if (TERMINAL_STATUSES.has(transfer.status)) continue;
        await this.processOne(transfer.id);
      }
    } catch (err) {
      logger.error({ err }, 'Unhandled error during relay tick');
    } finally {
      this.tickInProgress = false;
    }
  }

  private async processOne(transferId: string): Promise<void> {
    try {
      const result = await this.orchestrator.processTransfer(transferId);
      if (result.status === TransferStatus.COMPLETED) {
        metrics.transfersCompleted.increment();
        logger.info({ transferId }, 'Transfer completed');
      } else if (result.status === TransferStatus.FAILED) {
        metrics.transfersFailed.increment();
        logger.warn({ transferId, reason: result.failureReason }, 'Transfer failed');
      }
    } catch (err) {
      logger.error({ err, transferId }, 'Error processing transfer');
      metrics.connectorErrors.increment();
    }
  }

  private async retryWithDelay(transferId: string, delayMs: number): Promise<void> {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    try {
      await this.orchestrator.retryTransfer(transferId);
      metrics.transfersRetried.increment();
      logger.info({ transferId }, 'Transfer queued for retry');
      await this.processOne(transferId);
    } catch (err) {
      logger.error({ err, transferId }, 'Retry failed');
    }
  }

  private scheduleTick(): void {
    const config = getConfig();
    this.timer = setTimeout(async () => {
      if (!this.running) return;
      await this.tick();
      if (this.running) this.scheduleTick();
    }, config.RELAY_POLL_INTERVAL_MS);
  }
}
