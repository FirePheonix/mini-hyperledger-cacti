export class BridgeError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(message: string, code: string, statusCode = 500) {
    super(message);
    this.name = 'BridgeError';
    this.code = code;
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class TransferNotFoundError extends BridgeError {
  constructor(transferId: string) {
    super(`Transfer '${transferId}' not found`, 'TRANSFER_NOT_FOUND', 404);
  }
}

export class InvalidTransferStateError extends BridgeError {
  constructor(transferId: string, current: string, expected: string) {
    super(
      `Transfer '${transferId}' is in state '${current}', cannot transition to '${expected}'`,
      'INVALID_TRANSFER_STATE',
      409,
    );
  }
}

export class ConnectorNotFoundError extends BridgeError {
  constructor(ledgerId: string) {
    super(`No connector registered for ledger '${ledgerId}'`, 'CONNECTOR_NOT_FOUND', 404);
  }
}

export class ConnectorError extends BridgeError {
  constructor(message: string, ledgerId: string) {
    super(`[${ledgerId}] ${message}`, 'CONNECTOR_ERROR', 502);
  }
}

export class AssetNotFoundError extends BridgeError {
  constructor(assetId: string, ledgerId: string) {
    super(`Asset '${assetId}' not found on ledger '${ledgerId}'`, 'ASSET_NOT_FOUND', 404);
  }
}

export class AssetLockedError extends BridgeError {
  constructor(assetId: string, lockedByTransfer: string) {
    super(
      `Asset '${assetId}' is already locked by transfer '${lockedByTransfer}'`,
      'ASSET_LOCKED',
      409,
    );
  }
}

export class InsufficientBalanceError extends BridgeError {
  constructor(assetId: string, required: string, available: string) {
    super(
      `Insufficient balance for '${assetId}': required ${required}, available ${available}`,
      'INSUFFICIENT_BALANCE',
      409,
    );
  }
}

export class PolicyViolationError extends BridgeError {
  constructor(reason: string) {
    super(`Policy violation: ${reason}`, 'POLICY_VIOLATION', 403);
  }
}

export class VerifierError extends BridgeError {
  constructor(message: string) {
    super(message, 'VERIFIER_ERROR', 502);
  }
}

export class MintError extends BridgeError {
  constructor(message: string) {
    super(message, 'MINT_ERROR', 502);
  }
}

export class ValidationError extends BridgeError {
  constructor(message: string) {
    super(message, 'VALIDATION_ERROR', 400);
  }
}

export class ProofNotFoundError extends BridgeError {
  constructor(txId: string) {
    super(`Proof not found for transaction '${txId}'`, 'PROOF_NOT_FOUND', 404);
  }
}
