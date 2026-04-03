export enum BridgeEventType {
  TRANSFER_REQUESTED = 'transfer:requested',
  TRANSFER_POLICY_APPROVED = 'transfer:policy-approved',
  TRANSFER_SOURCE_LOCKED = 'transfer:source-locked',
  TRANSFER_PROOF_GENERATED = 'transfer:proof-generated',
  TRANSFER_VERIFIED = 'transfer:verified',
  TRANSFER_TARGET_MINTED = 'transfer:target-minted',
  TRANSFER_COMPLETED = 'transfer:completed',
  TRANSFER_FAILED = 'transfer:failed',
  TRANSFER_ROLLBACK_PENDING = 'transfer:rollback-pending',
  TRANSFER_ROLLED_BACK = 'transfer:rolled-back',
  CONNECTOR_CONNECTED = 'connector:connected',
  CONNECTOR_DISCONNECTED = 'connector:disconnected',
  CONNECTOR_ERROR = 'connector:error',
}

export interface TransferEventPayload extends Record<string, unknown> {
  transferId: string;
  status: string;
  sourceLedger: string;
  targetLedger: string;
  metadata?: Record<string, unknown>;
}

export interface ConnectorEventPayload extends Record<string, unknown> {
  ledgerId: string;
  ledgerType: string;
  message?: string;
}

export interface BridgeEvent<T = Record<string, unknown>> {
  type: BridgeEventType;
  timestamp: string;
  correlationId: string;
  payload: T;
}
