export interface TransactionProof {
  id: string;
  txId: string;
  ledgerId: string;
  blockHash: string;
  blockNumber: number;
  timestamp: string;
  payload: Record<string, unknown>;
  signature: string;
}

export interface VerificationContext {
  transferId: string;
  sourceLedger: string;
  targetLedger: string;
  assetId: string;
  amount: string;
}

export interface ProofVerificationResult {
  valid: boolean;
  verificationId: string;
  reason?: string;
  verifiedAt: string;
}

export interface IProofVerifier {
  verify(proof: TransactionProof, context: VerificationContext): Promise<ProofVerificationResult>;
  getSupportedLedgerTypes(): string[];
}
