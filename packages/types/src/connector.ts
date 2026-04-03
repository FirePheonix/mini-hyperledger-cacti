import type { TransactionProof } from './proof';

export enum LedgerType {
  ETHEREUM = 'ETHEREUM',
  FABRIC = 'FABRIC',
  MOCK = 'MOCK',
}

export interface Asset {
  id: string;
  type: string;
  owner: string;
  amount: string;
  metadata: Record<string, unknown>;
  locked: boolean;
  lockedByTransfer: string | null;
}

export interface LockAssetParams {
  assetId: string;
  assetType: string;
  amount: string;
  transferId: string;
  requester: string;
}

export interface LockReceipt {
  txId: string;
  assetId: string;
  lockedAmount: string;
  timestamp: string;
}

export interface UnlockAssetParams {
  assetId: string;
  transferId: string;
}

export interface MintParams {
  originalAssetId: string;
  assetType: string;
  amount: string;
  recipient: string;
  transferId: string;
  proofId: string;
}

export interface MintReceipt {
  txId: string;
  mintedAssetId: string;
  timestamp: string;
}

export interface BurnParams {
  assetId: string;
  transferId: string;
  requester: string;
}

export interface ConnectorStatus {
  ledgerId: string;
  ledgerType: LedgerType;
  connected: boolean;
  blockHeight?: number;
  latencyMs?: number;
  lastChecked: string;
  assetCount?: number;
}

export interface LedgerEvent {
  type: string;
  ledgerId: string;
  txId: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export type EventHandler = (event: LedgerEvent) => void | Promise<void>;

export interface ILedgerConnector {
  readonly ledgerId: string;
  readonly ledgerType: LedgerType;

  connect(): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;

  getAsset(assetId: string): Promise<Asset | null>;
  lockAsset(params: LockAssetParams): Promise<LockReceipt>;
  unlockAsset(params: UnlockAssetParams): Promise<void>;
  mintRepresentation(params: MintParams): Promise<MintReceipt>;
  burnRepresentation(params: BurnParams): Promise<void>;
  getTransactionProof(txId: string): Promise<TransactionProof>;
  listenToEvents(handler: EventHandler): void;
  removeEventListener(handler: EventHandler): void;

  getStatus(): ConnectorStatus;
}

// Re-export so connector implementations can import proof type from one place
export type { TransactionProof } from './proof';
