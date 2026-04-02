export enum TransferStatus {
  REQUESTED = 'REQUESTED',
  POLICY_APPROVED = 'POLICY_APPROVED',
  SOURCE_LOCKED = 'SOURCE_LOCKED',
  PROOF_GENERATED = 'PROOF_GENERATED',
  VERIFIED = 'VERIFIED',
  TARGET_MINTED = 'TARGET_MINTED',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  ROLLBACK_PENDING = 'ROLLBACK_PENDING',
  ROLLED_BACK = 'ROLLED_BACK',
}

export const TERMINAL_STATUSES: ReadonlySet<TransferStatus> = new Set([
  TransferStatus.COMPLETED,
  TransferStatus.FAILED,
  TransferStatus.ROLLED_BACK,
]);

export const RETRYABLE_STATUSES: ReadonlySet<TransferStatus> = new Set([
  TransferStatus.FAILED,
]);

export interface Transfer {
  id: string;
  correlationId: string;
  sourceLedger: string;
  targetLedger: string;
  assetId: string;
  assetType: string;
  amount: string;
  requester: string;
  status: TransferStatus;
  proofId: string | null;
  policyDecision: string | null;
  failureReason: string | null;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTransferRequest {
  sourceLedger: string;
  targetLedger: string;
  assetId: string;
  assetType: string;
  amount: string;
  requester: string;
  correlationId?: string;
}

export interface AuditEvent {
  id: string;
  transferId: string;
  type: string;
  actor: string;
  timestamp: string;
  metadata: Record<string, unknown>;
}

export interface TransferListQuery {
  status?: TransferStatus | 'ALL';
  sourceLedger?: string;
  targetLedger?: string;
  requester?: string;
  limit?: number;
  offset?: number;
}

export interface TransferListResult {
  items: Transfer[];
  total: number;
  limit: number;
  offset: number;
}
