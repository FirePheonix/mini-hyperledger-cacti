import { v4 as uuidv4 } from 'uuid';
import {
  ILedgerConnector,
  LedgerType,
  Asset,
  LockAssetParams,
  LockReceipt,
  UnlockAssetParams,
  MintParams,
  MintReceipt,
  BurnParams,
  ConnectorStatus,
  TransactionProof,
  LedgerEvent,
  EventHandler,
  AssetNotFoundError,
  AssetLockedError,
  ConnectorError,
} from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';

const logger = createLogger('connector:mock');

export interface MockLedgerOptions {
  ledgerId: string;
  failureRate?: number;
  latencyMs?: number;
}

export class MockLedgerConnector implements ILedgerConnector {
  readonly ledgerId: string;
  readonly ledgerType = LedgerType.MOCK;

  private _connected = false;
  private readonly failureRate: number;
  private readonly latencyMs: number;
  private readonly assets = new Map<string, Asset>();
  private readonly eventHandlers = new Set<EventHandler>();
  private blockHeight = 0;
  private readonly txIndex = new Map<string, { blockNumber: number; timestamp: string }>();

  constructor(options: MockLedgerOptions) {
    this.ledgerId = options.ledgerId;
    this.failureRate = options.failureRate ?? 0;
    this.latencyMs = options.latencyMs ?? 0;
  }

  async connect(): Promise<void> {
    await this.simulateLatency();
    this._connected = true;
    logger.info({ ledgerId: this.ledgerId }, 'Mock ledger connected');
    this.emit({ type: 'connector:connected', data: { ledgerId: this.ledgerId } });
  }

  async disconnect(): Promise<void> {
    this._connected = false;
    logger.info({ ledgerId: this.ledgerId }, 'Mock ledger disconnected');
  }

  isConnected(): boolean {
    return this._connected;
  }

  async getAsset(assetId: string): Promise<Asset | null> {
    this.assertConnected();
    await this.simulateLatency();
    return this.assets.get(assetId) ?? null;
  }

  async lockAsset(params: LockAssetParams): Promise<LockReceipt> {
    this.assertConnected();
    await this.simulateLatency();
    this.maybeThrow('lock');

    const asset = this.assets.get(params.assetId);
    if (!asset) throw new AssetNotFoundError(params.assetId, this.ledgerId);
    if (asset.locked) throw new AssetLockedError(params.assetId, asset.lockedByTransfer ?? 'unknown');

    const txId = uuidv4();
    const { blockNumber, timestamp } = this.mineBlock(txId);

    this.assets.set(params.assetId, {
      ...asset,
      locked: true,
      lockedByTransfer: params.transferId,
    });

    this.emit({ type: 'asset:locked', data: { assetId: params.assetId, txId, transferId: params.transferId } });

    return { txId, assetId: params.assetId, lockedAmount: params.amount, timestamp };
  }

  async unlockAsset(params: UnlockAssetParams): Promise<void> {
    this.assertConnected();
    await this.simulateLatency();

    const asset = this.assets.get(params.assetId);
    if (!asset) throw new AssetNotFoundError(params.assetId, this.ledgerId);

    this.assets.set(params.assetId, { ...asset, locked: false, lockedByTransfer: null });
    this.emit({ type: 'asset:unlocked', data: { assetId: params.assetId, transferId: params.transferId } });
  }

  async mintRepresentation(params: MintParams): Promise<MintReceipt> {
    this.assertConnected();
    await this.simulateLatency();
    this.maybeThrow('mint');

    const mintedAssetId = `mock-${params.assetType}-${uuidv4().slice(0, 8)}`;
    const txId = uuidv4();
    const { blockNumber, timestamp } = this.mineBlock(txId);

    this.assets.set(mintedAssetId, {
      id: mintedAssetId,
      type: params.assetType,
      owner: params.recipient,
      amount: params.amount,
      metadata: {
        transferId: params.transferId,
        proofId: params.proofId,
        originalAssetId: params.originalAssetId,
        bridged: true,
        blockNumber,
      },
      locked: false,
      lockedByTransfer: null,
    });

    logger.info({ mintedAssetId, txId, transferId: params.transferId }, 'Mock asset minted');
    this.emit({ type: 'asset:minted', data: { mintedAssetId, txId, transferId: params.transferId } });

    return { txId, mintedAssetId, timestamp };
  }

  async burnRepresentation(params: BurnParams): Promise<void> {
    this.assertConnected();
    await this.simulateLatency();

    if (!this.assets.has(params.assetId)) {
      throw new AssetNotFoundError(params.assetId, this.ledgerId);
    }

    this.assets.delete(params.assetId);
    this.emit({ type: 'asset:burned', data: { assetId: params.assetId, transferId: params.transferId } });
  }

  async getTransactionProof(txId: string): Promise<TransactionProof> {
    this.assertConnected();
    await this.simulateLatency();

    const entry = this.txIndex.get(txId);
    const blockNumber = entry?.blockNumber ?? this.blockHeight;
    const timestamp = entry?.timestamp ?? new Date().toISOString();

    return {
      id: uuidv4(),
      txId,
      ledgerId: this.ledgerId,
      blockHash: `mock-block-hash-${blockNumber}-${uuidv4().slice(0, 8)}`,
      blockNumber,
      timestamp,
      payload: { txId, ledger: this.ledgerId, mock: true },
      signature: `mock-sig-${uuidv4()}`,
    };
  }

  listenToEvents(handler: EventHandler): void {
    this.eventHandlers.add(handler);
  }

  removeEventListener(handler: EventHandler): void {
    this.eventHandlers.delete(handler);
  }

  getStatus(): ConnectorStatus {
    return {
      ledgerId: this.ledgerId,
      ledgerType: this.ledgerType,
      connected: this._connected,
      blockHeight: this.blockHeight,
      lastChecked: new Date().toISOString(),
      assetCount: this.assets.size,
    };
  }

  seedAsset(asset: Asset): void {
    this.assets.set(asset.id, asset);
  }

  private mineBlock(txId: string): { blockNumber: number; timestamp: string } {
    this.blockHeight++;
    const timestamp = new Date().toISOString();
    this.txIndex.set(txId, { blockNumber: this.blockHeight, timestamp });
    return { blockNumber: this.blockHeight, timestamp };
  }

  private maybeThrow(op: string): void {
    if (this.failureRate > 0 && Math.random() < this.failureRate) {
      throw new ConnectorError(`Simulated ${op} failure (rate=${this.failureRate})`, this.ledgerId);
    }
  }

  private async simulateLatency(): Promise<void> {
    if (this.latencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
    }
  }

  private emit(partial: { type: string; data: Record<string, unknown> }): void {
    const event: LedgerEvent = {
      type: partial.type,
      ledgerId: this.ledgerId,
      txId: uuidv4(),
      timestamp: new Date().toISOString(),
      data: partial.data,
    };
    for (const handler of this.eventHandlers) {
      Promise.resolve(handler(event)).catch((err) => {
        logger.error({ err, eventType: event.type }, 'Event handler error');
      });
    }
  }

  private assertConnected(): void {
    if (!this._connected) {
      throw new ConnectorError('Connector is not connected', this.ledgerId);
    }
  }
}
