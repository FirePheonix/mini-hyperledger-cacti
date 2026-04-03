import { v4 as uuidv4 } from 'uuid';
import {
  Transfer,
  TransferStatus,
  CreateTransferRequest,
  TransferListQuery,
  TransferListResult,
  BridgeEventType,
  TransferEventPayload,
  IPolicyEngine,
  IProofVerifier,
  TransferNotFoundError,
  PolicyViolationError,
  ConnectorError,
  AssetNotFoundError,
  RETRYABLE_STATUSES,
  TERMINAL_STATUSES,
} from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';
import { getConfig } from '@cacti-bridge/config';
import { TransferRepository, AuditRepository } from '@cacti-bridge/persistence';
import { ConnectorRegistry } from './connector-registry';
import { assertTransition } from './state-machine';
import { eventBus, createBridgeEvent } from './event-bus';

const logger = createLogger('core:orchestrator');

export interface OrchestratorDeps {
  transferRepo: TransferRepository;
  auditRepo: AuditRepository;
  connectorRegistry: ConnectorRegistry;
  policyEngine: IPolicyEngine;
  verifier: IProofVerifier;
}

export class TransferOrchestrator {
  private readonly transferRepo: TransferRepository;
  private readonly auditRepo: AuditRepository;
  private readonly registry: ConnectorRegistry;
  private readonly policyEngine: IPolicyEngine;
  private readonly verifier: IProofVerifier;

  constructor(deps: OrchestratorDeps) {
    this.transferRepo = deps.transferRepo;
    this.auditRepo = deps.auditRepo;
    this.registry = deps.connectorRegistry;
    this.policyEngine = deps.policyEngine;
    this.verifier = deps.verifier;
  }

  async initiateTransfer(req: CreateTransferRequest): Promise<Transfer> {
    const transfer = this.transferRepo.create(req);

    this.auditRepo.create({
      transferId: transfer.id,
      type: BridgeEventType.TRANSFER_REQUESTED,
      actor: req.requester,
      metadata: { sourceLedger: req.sourceLedger, targetLedger: req.targetLedger, amount: req.amount },
    });

    eventBus.publish(
      createBridgeEvent<TransferEventPayload>(
        BridgeEventType.TRANSFER_REQUESTED,
        transfer.correlationId,
        { transferId: transfer.id, status: transfer.status, sourceLedger: transfer.sourceLedger, targetLedger: transfer.targetLedger },
      ),
    );

    logger.info({ transferId: transfer.id, sourceLedger: req.sourceLedger, targetLedger: req.targetLedger }, 'Transfer initiated');
    return transfer;
  }

  async processTransfer(transferId: string): Promise<Transfer> {
    let transfer = this.getTransferOrThrow(transferId);

    if (TERMINAL_STATUSES.has(transfer.status)) {
      logger.warn({ transferId, status: transfer.status }, 'Transfer already in terminal state, skipping');
      return transfer;
    }

    try {
      transfer = await this.runPolicyCheck(transfer);
      transfer = await this.lockSourceAsset(transfer);
      transfer = await this.generateProof(transfer);
      transfer = await this.verifyProof(transfer);
      transfer = await this.mintOnTarget(transfer);
      transfer = await this.complete(transfer);
    } catch (err) {
      transfer = await this.handleFailure(transfer, err);
    }

    return transfer;
  }

  async retryTransfer(transferId: string): Promise<Transfer> {
    const transfer = this.getTransferOrThrow(transferId);

    if (!RETRYABLE_STATUSES.has(transfer.status)) {
      throw new Error(`Transfer ${transferId} is in status '${transfer.status}' and cannot be retried`);
    }

    const config = getConfig();
    if (transfer.retryCount >= config.RELAY_MAX_RETRIES) {
      throw new Error(`Transfer ${transferId} has exceeded max retries (${config.RELAY_MAX_RETRIES})`);
    }

    this.transferRepo.incrementRetry(transferId);

    const reset = this.transferRepo.updateStatus(transferId, TransferStatus.REQUESTED);

    this.auditRepo.create({
      transferId,
      type: 'transfer:retry',
      actor: 'system',
      metadata: { retryCount: reset.retryCount, previousStatus: transfer.status },
    });

    logger.info({ transferId, retryCount: reset.retryCount }, 'Transfer queued for retry');
    return reset;
  }

  async rollbackTransfer(transferId: string): Promise<Transfer> {
    let transfer = this.getTransferOrThrow(transferId);

    assertTransition(transferId, transfer.status, TransferStatus.ROLLBACK_PENDING);
    transfer = this.transition(transfer, TransferStatus.ROLLBACK_PENDING);

    try {
      if (transfer.sourceLedger && transfer.assetId) {
        const sourceConnector = this.registry.get(transfer.sourceLedger);
        try {
          await sourceConnector.unlockAsset({ assetId: transfer.assetId, transferId });
          logger.info({ transferId }, 'Source asset unlocked during rollback');
        } catch (unlockErr) {
          if (unlockErr instanceof AssetNotFoundError) {
            logger.info({ transferId }, 'Asset not found during rollback unlock — treating as no-op');
          } else {
            throw unlockErr;
          }
        }
      }

      transfer = this.transition(transfer, TransferStatus.ROLLED_BACK);

      this.auditRepo.create({
        transferId,
        type: BridgeEventType.TRANSFER_ROLLED_BACK,
        actor: 'system',
        metadata: {},
      });

      eventBus.publish(
        createBridgeEvent<TransferEventPayload>(
          BridgeEventType.TRANSFER_ROLLED_BACK,
          transfer.correlationId,
          { transferId, status: transfer.status, sourceLedger: transfer.sourceLedger, targetLedger: transfer.targetLedger },
        ),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error({ transferId, err }, 'Rollback failed');
      transfer = this.transferRepo.updateStatus(transferId, TransferStatus.FAILED, {
        failureReason: `Rollback failed: ${message}`,
      });
    }

    return transfer;
  }

  getTransfer(transferId: string): Transfer | null {
    return this.transferRepo.findById(transferId);
  }

  listTransfers(query: TransferListQuery): TransferListResult {
    return this.transferRepo.list(query);
  }

  getAuditTrail(transferId: string) {
    this.getTransferOrThrow(transferId);
    return this.auditRepo.findByTransferId(transferId);
  }

  private async runPolicyCheck(transfer: Transfer): Promise<Transfer> {
    assertTransition(transfer.id, transfer.status, TransferStatus.POLICY_APPROVED);

    const decision = await this.policyEngine.evaluate({
      transferId: transfer.id,
      sourceLedger: transfer.sourceLedger,
      targetLedger: transfer.targetLedger,
      assetId: transfer.assetId,
      assetType: transfer.assetType,
      amount: transfer.amount,
      requester: transfer.requester,
    });

    if (!decision.approved) {
      throw new PolicyViolationError(decision.reason ?? 'Policy denied');
    }

    const updated = this.transferRepo.updateStatus(transfer.id, TransferStatus.POLICY_APPROVED, {
      policyDecision: JSON.stringify(decision),
    });

    this.auditRepo.create({
      transferId: transfer.id,
      type: BridgeEventType.TRANSFER_POLICY_APPROVED,
      actor: 'policy-engine',
      metadata: { policyId: decision.policyId, appliedRules: decision.appliedRules },
    });

    eventBus.publish(
      createBridgeEvent<TransferEventPayload>(
        BridgeEventType.TRANSFER_POLICY_APPROVED,
        transfer.correlationId,
        { transferId: transfer.id, status: TransferStatus.POLICY_APPROVED, sourceLedger: transfer.sourceLedger, targetLedger: transfer.targetLedger },
      ),
    );

    logger.info({ transferId: transfer.id }, 'Policy approved');
    return updated;
  }

  private async lockSourceAsset(transfer: Transfer): Promise<Transfer> {
    assertTransition(transfer.id, transfer.status, TransferStatus.SOURCE_LOCKED);

    const connector = this.registry.get(transfer.sourceLedger);

    const asset = await connector.getAsset(transfer.assetId);
    if (!asset) {
      throw new AssetNotFoundError(transfer.assetId, transfer.sourceLedger);
    }

    const config = getConfig();
    if (Math.random() < config.SIM_SOURCE_FAILURE_RATE) {
      throw new ConnectorError('Simulated source lock failure', transfer.sourceLedger);
    }

    const receipt = await connector.lockAsset({
      assetId: transfer.assetId,
      assetType: transfer.assetType,
      amount: transfer.amount,
      transferId: transfer.id,
      requester: transfer.requester,
    });

    const updated = this.transition(transfer, TransferStatus.SOURCE_LOCKED, { metadata: { lockTxId: receipt.txId } });

    this.auditRepo.create({
      transferId: transfer.id,
      type: BridgeEventType.TRANSFER_SOURCE_LOCKED,
      actor: connector.ledgerId,
      metadata: { txId: receipt.txId, lockedAmount: receipt.lockedAmount },
    });

    eventBus.publish(
      createBridgeEvent<TransferEventPayload>(
        BridgeEventType.TRANSFER_SOURCE_LOCKED,
        transfer.correlationId,
        { transferId: transfer.id, status: TransferStatus.SOURCE_LOCKED, sourceLedger: transfer.sourceLedger, targetLedger: transfer.targetLedger, metadata: { txId: receipt.txId } },
      ),
    );

    logger.info({ transferId: transfer.id, txId: receipt.txId }, 'Source asset locked');
    return updated;
  }

  private async generateProof(transfer: Transfer): Promise<Transfer> {
    assertTransition(transfer.id, transfer.status, TransferStatus.PROOF_GENERATED);

    const config = getConfig();
    if (config.SIM_PROOF_DELAY_MS > 0) {
      await new Promise((resolve) => setTimeout(resolve, config.SIM_PROOF_DELAY_MS));
    }

    const connector = this.registry.get(transfer.sourceLedger);
    const lockTxId = this.getLastLockTxId(transfer.id);
    const proof = await connector.getTransactionProof(lockTxId ?? transfer.assetId);

    const updated = this.transferRepo.updateStatus(transfer.id, TransferStatus.PROOF_GENERATED, {
      proofId: proof.id,
    });

    this.auditRepo.create({
      transferId: transfer.id,
      type: BridgeEventType.TRANSFER_PROOF_GENERATED,
      actor: connector.ledgerId,
      metadata: { proofId: proof.id, txId: proof.txId, blockNumber: proof.blockNumber },
    });

    eventBus.publish(
      createBridgeEvent<TransferEventPayload>(
        BridgeEventType.TRANSFER_PROOF_GENERATED,
        transfer.correlationId,
        { transferId: transfer.id, status: TransferStatus.PROOF_GENERATED, sourceLedger: transfer.sourceLedger, targetLedger: transfer.targetLedger, metadata: { proofId: proof.id } },
      ),
    );

    logger.info({ transferId: transfer.id, proofId: proof.id }, 'Proof generated');
    return updated;
  }

  private async verifyProof(transfer: Transfer): Promise<Transfer> {
    assertTransition(transfer.id, transfer.status, TransferStatus.VERIFIED);

    const config = getConfig();
    if (Math.random() < config.SIM_VERIFIER_FAILURE_RATE) {
      throw new Error('Simulated verifier failure');
    }

    const connector = this.registry.get(transfer.sourceLedger);
    const lockTxId = this.getLastLockTxId(transfer.id);
    const proof = await connector.getTransactionProof(lockTxId ?? transfer.assetId);

    const result = await this.verifier.verify(proof, {
      transferId: transfer.id,
      sourceLedger: transfer.sourceLedger,
      targetLedger: transfer.targetLedger,
      assetId: transfer.assetId,
      amount: transfer.amount,
    });

    if (!result.valid) {
      throw new Error(`Proof verification failed: ${result.reason}`);
    }

    const updated = this.transition(transfer, TransferStatus.VERIFIED);

    this.auditRepo.create({
      transferId: transfer.id,
      type: BridgeEventType.TRANSFER_VERIFIED,
      actor: 'verifier',
      metadata: { verificationId: result.verificationId },
    });

    eventBus.publish(
      createBridgeEvent<TransferEventPayload>(
        BridgeEventType.TRANSFER_VERIFIED,
        transfer.correlationId,
        { transferId: transfer.id, status: TransferStatus.VERIFIED, sourceLedger: transfer.sourceLedger, targetLedger: transfer.targetLedger },
      ),
    );

    logger.info({ transferId: transfer.id, verificationId: result.verificationId }, 'Proof verified');
    return updated;
  }

  private async mintOnTarget(transfer: Transfer): Promise<Transfer> {
    assertTransition(transfer.id, transfer.status, TransferStatus.TARGET_MINTED);

    const config = getConfig();
    if (Math.random() < config.SIM_MINT_FAILURE_RATE) {
      throw new ConnectorError('Simulated mint failure', transfer.targetLedger);
    }

    const connector = this.registry.get(transfer.targetLedger);
    const receipt = await connector.mintRepresentation({
      originalAssetId: transfer.assetId,
      assetType: transfer.assetType,
      amount: transfer.amount,
      recipient: transfer.requester,
      transferId: transfer.id,
      proofId: transfer.proofId ?? uuidv4(),
    });

    const updated = this.transition(transfer, TransferStatus.TARGET_MINTED);

    this.auditRepo.create({
      transferId: transfer.id,
      type: BridgeEventType.TRANSFER_TARGET_MINTED,
      actor: connector.ledgerId,
      metadata: { mintTxId: receipt.txId, mintedAssetId: receipt.mintedAssetId },
    });

    eventBus.publish(
      createBridgeEvent<TransferEventPayload>(
        BridgeEventType.TRANSFER_TARGET_MINTED,
        transfer.correlationId,
        { transferId: transfer.id, status: TransferStatus.TARGET_MINTED, sourceLedger: transfer.sourceLedger, targetLedger: transfer.targetLedger, metadata: { mintTxId: receipt.txId } },
      ),
    );

    logger.info({ transferId: transfer.id, txId: receipt.txId }, 'Asset minted on target');
    return updated;
  }

  private async complete(transfer: Transfer): Promise<Transfer> {
    assertTransition(transfer.id, transfer.status, TransferStatus.COMPLETED);

    const updated = this.transition(transfer, TransferStatus.COMPLETED);

    this.auditRepo.create({
      transferId: transfer.id,
      type: BridgeEventType.TRANSFER_COMPLETED,
      actor: 'system',
      metadata: {},
    });

    eventBus.publish(
      createBridgeEvent<TransferEventPayload>(
        BridgeEventType.TRANSFER_COMPLETED,
        transfer.correlationId,
        { transferId: transfer.id, status: TransferStatus.COMPLETED, sourceLedger: transfer.sourceLedger, targetLedger: transfer.targetLedger },
      ),
    );

    logger.info({ transferId: transfer.id }, 'Transfer completed');
    return updated;
  }

  private async handleFailure(transfer: Transfer, err: unknown): Promise<Transfer> {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ transferId: transfer.id, err, status: transfer.status }, 'Transfer step failed');

    const updated = this.transferRepo.updateStatus(transfer.id, TransferStatus.FAILED, {
      failureReason: message,
    });

    this.auditRepo.create({
      transferId: transfer.id,
      type: BridgeEventType.TRANSFER_FAILED,
      actor: 'system',
      metadata: { reason: message, failedAtStatus: transfer.status },
    });

    eventBus.publish(
      createBridgeEvent<TransferEventPayload>(
        BridgeEventType.TRANSFER_FAILED,
        transfer.correlationId,
        { transferId: transfer.id, status: TransferStatus.FAILED, sourceLedger: transfer.sourceLedger, targetLedger: transfer.targetLedger, metadata: { reason: message } },
      ),
    );

    return updated;
  }

  private transition(
    transfer: Transfer,
    to: TransferStatus,
    _extra?: { metadata?: Record<string, unknown> },
  ): Transfer {
    assertTransition(transfer.id, transfer.status, to);
    return this.transferRepo.updateStatus(transfer.id, to);
  }

  private getTransferOrThrow(transferId: string): Transfer {
    const transfer = this.transferRepo.findById(transferId);
    if (!transfer) throw new TransferNotFoundError(transferId);
    return transfer;
  }

  private getLastLockTxId(transferId: string): string | null {
    const events = this.auditRepo.findByTransferId(transferId);
    const lockEvent = [...events].reverse().find((e) => e.type === BridgeEventType.TRANSFER_SOURCE_LOCKED);
    return (lockEvent?.metadata?.txId as string) ?? null;
  }
}
