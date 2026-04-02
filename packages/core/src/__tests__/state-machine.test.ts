import { describe, it, expect } from 'vitest';
import { canTransition, assertTransition, getAllowedTransitions } from '../state-machine';
import { TransferStatus, InvalidTransferStateError } from '@cacti-bridge/types';

describe('canTransition', () => {
  it('allows valid forward transitions', () => {
    expect(canTransition(TransferStatus.REQUESTED, TransferStatus.POLICY_APPROVED)).toBe(true);
    expect(canTransition(TransferStatus.POLICY_APPROVED, TransferStatus.SOURCE_LOCKED)).toBe(true);
    expect(canTransition(TransferStatus.SOURCE_LOCKED, TransferStatus.PROOF_GENERATED)).toBe(true);
    expect(canTransition(TransferStatus.PROOF_GENERATED, TransferStatus.VERIFIED)).toBe(true);
    expect(canTransition(TransferStatus.VERIFIED, TransferStatus.TARGET_MINTED)).toBe(true);
    expect(canTransition(TransferStatus.TARGET_MINTED, TransferStatus.COMPLETED)).toBe(true);
  });

  it('allows failure transitions from every non-terminal step', () => {
    const failableStatuses = [
      TransferStatus.REQUESTED,
      TransferStatus.POLICY_APPROVED,
      TransferStatus.SOURCE_LOCKED,
      TransferStatus.PROOF_GENERATED,
      TransferStatus.VERIFIED,
      TransferStatus.TARGET_MINTED,
    ];
    for (const status of failableStatuses) {
      expect(canTransition(status, TransferStatus.FAILED)).toBe(true);
    }
  });

  it('allows retry: FAILED → REQUESTED', () => {
    expect(canTransition(TransferStatus.FAILED, TransferStatus.REQUESTED)).toBe(true);
  });

  it('allows rollback path: FAILED → ROLLBACK_PENDING → ROLLED_BACK', () => {
    expect(canTransition(TransferStatus.FAILED, TransferStatus.ROLLBACK_PENDING)).toBe(true);
    expect(canTransition(TransferStatus.ROLLBACK_PENDING, TransferStatus.ROLLED_BACK)).toBe(true);
  });

  it('rejects backward jumps', () => {
    expect(canTransition(TransferStatus.VERIFIED, TransferStatus.REQUESTED)).toBe(false);
    expect(canTransition(TransferStatus.COMPLETED, TransferStatus.REQUESTED)).toBe(false);
    expect(canTransition(TransferStatus.SOURCE_LOCKED, TransferStatus.POLICY_APPROVED)).toBe(false);
  });

  it('rejects skip-ahead transitions', () => {
    expect(canTransition(TransferStatus.REQUESTED, TransferStatus.VERIFIED)).toBe(false);
    expect(canTransition(TransferStatus.POLICY_APPROVED, TransferStatus.TARGET_MINTED)).toBe(false);
  });

  it('rejects transitions out of terminal states', () => {
    expect(canTransition(TransferStatus.COMPLETED, TransferStatus.FAILED)).toBe(false);
    expect(canTransition(TransferStatus.ROLLED_BACK, TransferStatus.REQUESTED)).toBe(false);
  });
});

describe('assertTransition', () => {
  it('does not throw for valid transitions', () => {
    expect(() =>
      assertTransition('t-1', TransferStatus.REQUESTED, TransferStatus.POLICY_APPROVED),
    ).not.toThrow();
  });

  it('throws InvalidTransferStateError for invalid transitions', () => {
    expect(() =>
      assertTransition('t-1', TransferStatus.COMPLETED, TransferStatus.REQUESTED),
    ).toThrowError(InvalidTransferStateError);
  });

  it('error message includes transferId, current, and expected state', () => {
    try {
      assertTransition('my-transfer', TransferStatus.COMPLETED, TransferStatus.FAILED);
    } catch (err) {
      expect(err).toBeInstanceOf(InvalidTransferStateError);
      const e = err as InvalidTransferStateError;
      expect(e.message).toContain('my-transfer');
      expect(e.message).toContain(TransferStatus.COMPLETED);
      expect(e.message).toContain(TransferStatus.FAILED);
      expect(e.statusCode).toBe(409);
    }
  });
});

describe('getAllowedTransitions', () => {
  it('returns all valid next states from REQUESTED', () => {
    const allowed = getAllowedTransitions(TransferStatus.REQUESTED);
    expect(allowed).toContain(TransferStatus.POLICY_APPROVED);
    expect(allowed).toContain(TransferStatus.FAILED);
    expect(allowed).toHaveLength(2);
  });

  it('returns empty array for COMPLETED', () => {
    expect(getAllowedTransitions(TransferStatus.COMPLETED)).toHaveLength(0);
  });

  it('returns empty array for ROLLED_BACK', () => {
    expect(getAllowedTransitions(TransferStatus.ROLLED_BACK)).toHaveLength(0);
  });
});
