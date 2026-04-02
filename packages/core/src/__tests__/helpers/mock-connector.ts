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
  EventHandler,
} from '@cacti-bridge/types';
import { v4 as uuidv4 } from 'uuid';

export class MockConnector implements ILedgerConnector {
  readonly ledgerId: string;
  readonly ledgerType = LedgerType.MOCK;
  private _connected = false;

  shouldFailLock = false;
  shouldFailMint = false;

  private assets: Map<string, Asset> = new Map();

  constructor(ledgerId: string, initialAssets: Asset[] = []) {
    this.ledgerId = ledgerId;
    for (const a of initialAssets) {
      this.assets.set(a.id, a);
    }
  }

  async connect(): Promise<void> { this._connected = true; }
  async disconnect(): Promise<void> { this._connected = false; }
  isConnected(): boolean { return this._connected; }

  async getAsset(assetId: string): Promise<Asset | null> {
    return this.assets.get(assetId) ?? null;
  }

  async lockAsset(params: LockAssetParams): Promise<LockReceipt> {
    if (this.shouldFailLock) throw new Error('Mock lock failure');
    const asset = this.assets.get(params.assetId);
    if (asset) {
      asset.locked = true;
      asset.lockedByTransfer = params.transferId;
    }
    return { txId: uuidv4(), assetId: params.assetId, lockedAmount: params.amount, timestamp: new Date().toISOString() };
  }

  async unlockAsset(params: UnlockAssetParams): Promise<void> {
    const asset = this.assets.get(params.assetId);
    if (asset) {
      asset.locked = false;
      asset.lockedByTransfer = null;
    }
  }

  async mintRepresentation(params: MintParams): Promise<MintReceipt> {
    if (this.shouldFailMint) throw new Error('Mock mint failure');
    const mintedId = `minted-${params.originalAssetId}-${uuidv4().slice(0, 8)}`;
    this.assets.set(mintedId, {
      id: mintedId,
      type: params.assetType,
      owner: params.recipient,
      amount: params.amount,
      metadata: { transferId: params.transferId },
      locked: false,
      lockedByTransfer: null,
    });
    return { txId: uuidv4(), mintedAssetId: mintedId, timestamp: new Date().toISOString() };
  }

  async burnRepresentation(params: BurnParams): Promise<void> {
    this.assets.delete(params.assetId);
  }

  async getTransactionProof(txId: string): Promise<TransactionProof> {
    return {
      id: uuidv4(),
      txId,
      ledgerId: this.ledgerId,
      blockHash: `0x${uuidv4().replace(/-/g, '')}`,
      blockNumber: Math.floor(Math.random() * 1_000_000),
      timestamp: new Date().toISOString(),
      payload: { txId },
      signature: `sig-${uuidv4()}`,
    };
  }

  listenToEvents(_handler: EventHandler): void {}
  removeEventListener(_handler: EventHandler): void {}

  getStatus(): ConnectorStatus {
    return {
      ledgerId: this.ledgerId,
      ledgerType: this.ledgerType,
      connected: this._connected,
      lastChecked: new Date().toISOString(),
    };
  }

  addAsset(asset: Asset): void {
    this.assets.set(asset.id, asset);
  }
}
