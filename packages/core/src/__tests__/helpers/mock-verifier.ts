import {
  IProofVerifier,
  TransactionProof,
  VerificationContext,
  ProofVerificationResult,
} from '@cacti-bridge/types';
import { v4 as uuidv4 } from 'uuid';

export class MockVerifier implements IProofVerifier {
  private _valid = true;
  private _reason: string | undefined;

  setValid(valid: boolean, reason?: string): void {
    this._valid = valid;
    this._reason = reason;
  }

  async verify(
    _proof: TransactionProof,
    _ctx: VerificationContext,
  ): Promise<ProofVerificationResult> {
    return {
      valid: this._valid,
      verificationId: uuidv4(),
      reason: this._valid ? undefined : (this._reason ?? 'invalid proof'),
      verifiedAt: new Date().toISOString(),
    };
  }

  getSupportedLedgerTypes(): string[] {
    return ['MOCK', 'ETHEREUM', 'FABRIC'];
  }
}
