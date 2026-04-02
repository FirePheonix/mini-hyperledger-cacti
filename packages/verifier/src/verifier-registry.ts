import { IProofVerifier, TransactionProof, VerificationContext, ProofVerificationResult } from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';

const logger = createLogger('verifier:registry');

export class VerifierRegistry implements IProofVerifier {
  private readonly verifiers: IProofVerifier[] = [];

  register(verifier: IProofVerifier): void {
    this.verifiers.push(verifier);
    logger.info(
      { supportedTypes: verifier.getSupportedLedgerTypes() },
      'Proof verifier registered',
    );
  }

  getSupportedLedgerTypes(): string[] {
    return [...new Set(this.verifiers.flatMap((v) => v.getSupportedLedgerTypes()))];
  }

  async verify(
    proof: TransactionProof,
    ctx: VerificationContext,
  ): Promise<ProofVerificationResult> {
    const verifier = this.verifiers.find((v) =>
      v.getSupportedLedgerTypes().some(
        (t) => t.toUpperCase() === proof.ledgerId.split('-')[0]?.toUpperCase() || v.getSupportedLedgerTypes().includes('*'),
      ),
    );

    if (!verifier) {
      logger.warn({ ledgerId: proof.ledgerId }, 'No verifier found for ledger type, using first available');
      if (this.verifiers.length === 0) {
        return {
          valid: false,
          verificationId: 'no-verifier',
          reason: 'No verifier registered',
          verifiedAt: new Date().toISOString(),
        };
      }
      return this.verifiers[0].verify(proof, ctx);
    }

    return verifier.verify(proof, ctx);
  }
}
