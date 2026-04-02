import { v4 as uuidv4 } from 'uuid';
import {
  IProofVerifier,
  TransactionProof,
  VerificationContext,
  ProofVerificationResult,
  LedgerType,
} from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';

const logger = createLogger('verifier:mock');

export class MockProofVerifier implements IProofVerifier {
  getSupportedLedgerTypes(): string[] {
    return [LedgerType.ETHEREUM, LedgerType.FABRIC, LedgerType.MOCK];
  }

  async verify(
    proof: TransactionProof,
    ctx: VerificationContext,
  ): Promise<ProofVerificationResult> {
    logger.debug(
      { transferId: ctx.transferId, proofId: proof.id, ledgerId: proof.ledgerId },
      'Verifying proof',
    );

    const issues = this.validateProofStructure(proof, ctx);

    if (issues.length > 0) {
      logger.warn({ transferId: ctx.transferId, issues }, 'Proof verification failed');
      return {
        valid: false,
        verificationId: uuidv4(),
        reason: issues.join('; '),
        verifiedAt: new Date().toISOString(),
      };
    }

    logger.info({ transferId: ctx.transferId, proofId: proof.id }, 'Proof verified successfully');
    return {
      valid: true,
      verificationId: uuidv4(),
      verifiedAt: new Date().toISOString(),
    };
  }

  private validateProofStructure(
    proof: TransactionProof,
    ctx: VerificationContext,
  ): string[] {
    const issues: string[] = [];

    if (!proof.id) {
      issues.push('Proof is missing id');
    }
    if (!proof.txId) {
      issues.push('Proof is missing txId');
    }
    if (!proof.ledgerId) {
      issues.push('Proof is missing ledgerId');
    }
    if (!proof.blockHash || proof.blockHash.length < 8) {
      issues.push('Proof has invalid or missing blockHash');
    }
    if (typeof proof.blockNumber !== 'number' || proof.blockNumber < 0) {
      issues.push('Proof has invalid blockNumber');
    }
    if (!proof.signature) {
      issues.push('Proof is missing signature');
    }
    if (!proof.timestamp) {
      issues.push('Proof is missing timestamp');
    }

    const proofTime = new Date(proof.timestamp).getTime();
    if (isNaN(proofTime)) {
      issues.push('Proof timestamp is not a valid ISO date');
    } else {
      const ageMs = Date.now() - proofTime;
      const maxAgeMs = 24 * 60 * 60 * 1000;
      if (ageMs > maxAgeMs) {
        issues.push(`Proof is too old: ${Math.floor(ageMs / 60000)} minutes`);
      }
    }

    if (proof.ledgerId !== ctx.sourceLedger) {
      issues.push(
        `Proof ledgerId '${proof.ledgerId}' does not match source ledger '${ctx.sourceLedger}'`,
      );
    }

    return issues;
  }
}
