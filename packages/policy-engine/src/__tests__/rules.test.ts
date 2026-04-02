import { describe, it, expect, beforeEach } from 'vitest';
import { evaluateAllowedPairs } from '../rules/allowed-pairs.rule';
import { evaluateMaxAmount } from '../rules/max-amount.rule';
import { evaluateAssetType } from '../rules/asset-type.rule';
import { evaluateCallerAuth } from '../rules/caller-auth.rule';
import { evaluateRateLimit, resetRateLimitWindows } from '../rules/rate-limit.rule';
import { PolicyEvaluationContext } from '@cacti-bridge/types';

const baseCtx: PolicyEvaluationContext = {
  transferId: 'txn-001',
  sourceLedger: 'ethereum-mainnet',
  targetLedger: 'fabric-network-1',
  assetId: 'asset-001',
  assetType: 'ETH',
  amount: '100',
  requester: '0xAlice',
};

describe('evaluateAllowedPairs', () => {
  it('approves when pairs is wildcard "*"', () => {
    const result = evaluateAllowedPairs(baseCtx, { pairs: ['*'] });
    expect(result.approved).toBe(true);
  });

  it('approves when exact pair is listed', () => {
    const result = evaluateAllowedPairs(baseCtx, {
      pairs: ['ethereum-mainnet:fabric-network-1'],
    });
    expect(result.approved).toBe(true);
  });

  it('denies when pair is not listed', () => {
    const result = evaluateAllowedPairs(baseCtx, {
      pairs: ['fabric-network-1:ethereum-mainnet'],
    });
    expect(result.approved).toBe(false);
    expect(result.reason).toContain('ethereum-mainnet:fabric-network-1');
  });

  it('denies when list is empty', () => {
    const result = evaluateAllowedPairs(baseCtx, { pairs: [] });
    expect(result.approved).toBe(false);
  });
});

describe('evaluateMaxAmount', () => {
  it('approves when amount is below max', () => {
    const result = evaluateMaxAmount(baseCtx, { maxAmount: 1000 });
    expect(result.approved).toBe(true);
  });

  it('approves when amount equals max', () => {
    const result = evaluateMaxAmount({ ...baseCtx, amount: '1000' }, { maxAmount: 1000 });
    expect(result.approved).toBe(true);
  });

  it('denies when amount exceeds max', () => {
    const result = evaluateMaxAmount({ ...baseCtx, amount: '1001' }, { maxAmount: 1000 });
    expect(result.approved).toBe(false);
    expect(result.reason).toContain('1001');
    expect(result.reason).toContain('1000');
  });

  it('denies when amount is not a valid number', () => {
    const result = evaluateMaxAmount({ ...baseCtx, amount: 'not-a-number' }, { maxAmount: 1000 });
    expect(result.approved).toBe(false);
    expect(result.reason).toContain('Invalid amount');
  });

  it('handles decimal amounts', () => {
    const result = evaluateMaxAmount({ ...baseCtx, amount: '99.99' }, { maxAmount: 100 });
    expect(result.approved).toBe(true);
  });
});

describe('evaluateAssetType', () => {
  it('approves when types is wildcard "*"', () => {
    const result = evaluateAssetType(baseCtx, { allowedTypes: ['*'] });
    expect(result.approved).toBe(true);
  });

  it('approves when asset type is in the list', () => {
    const result = evaluateAssetType(baseCtx, { allowedTypes: ['ETH', 'USDC'] });
    expect(result.approved).toBe(true);
  });

  it('denies when asset type is not in the list', () => {
    const result = evaluateAssetType(baseCtx, { allowedTypes: ['USDC', 'BOND'] });
    expect(result.approved).toBe(false);
    expect(result.reason).toContain('ETH');
    expect(result.reason).toContain('USDC');
  });

  it('is case-sensitive', () => {
    const result = evaluateAssetType({ ...baseCtx, assetType: 'eth' }, { allowedTypes: ['ETH'] });
    expect(result.approved).toBe(false);
  });
});

describe('evaluateCallerAuth', () => {
  it('approves when callers is wildcard "*"', () => {
    const result = evaluateCallerAuth(baseCtx, { allowedCallers: ['*'] });
    expect(result.approved).toBe(true);
  });

  it('approves when requester is in the list', () => {
    const result = evaluateCallerAuth(baseCtx, { allowedCallers: ['0xAlice', '0xBob'] });
    expect(result.approved).toBe(true);
  });

  it('denies when requester is not in the list', () => {
    const result = evaluateCallerAuth(baseCtx, { allowedCallers: ['0xBob'] });
    expect(result.approved).toBe(false);
    expect(result.reason).toContain('0xAlice');
  });

  it('denies when list is empty', () => {
    const result = evaluateCallerAuth(baseCtx, { allowedCallers: [] });
    expect(result.approved).toBe(false);
  });
});

describe('evaluateRateLimit', () => {
  beforeEach(() => {
    resetRateLimitWindows();
  });

  it('approves first request within window', () => {
    const result = evaluateRateLimit(baseCtx, { maxTransfersPerWindow: 3, windowMs: 60_000 });
    expect(result.approved).toBe(true);
  });

  it('approves up to the max requests', () => {
    for (let i = 0; i < 3; i++) {
      const result = evaluateRateLimit(baseCtx, { maxTransfersPerWindow: 3, windowMs: 60_000 });
      expect(result.approved).toBe(true);
    }
  });

  it('denies when over the limit', () => {
    for (let i = 0; i < 3; i++) {
      evaluateRateLimit(baseCtx, { maxTransfersPerWindow: 3, windowMs: 60_000 });
    }
    const result = evaluateRateLimit(baseCtx, { maxTransfersPerWindow: 3, windowMs: 60_000 });
    expect(result.approved).toBe(false);
    expect(result.reason).toContain('Rate limit exceeded');
  });

  it('tracks different requesters independently', () => {
    for (let i = 0; i < 3; i++) {
      evaluateRateLimit(baseCtx, { maxTransfersPerWindow: 3, windowMs: 60_000 });
    }
    const result = evaluateRateLimit(
      { ...baseCtx, requester: '0xBob' },
      { maxTransfersPerWindow: 3, windowMs: 60_000 },
    );
    expect(result.approved).toBe(true);
  });

  it('resets after window expires', () => {
    for (let i = 0; i < 3; i++) {
      evaluateRateLimit(baseCtx, { maxTransfersPerWindow: 3, windowMs: 1 });
    }
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        const result = evaluateRateLimit(baseCtx, { maxTransfersPerWindow: 3, windowMs: 1 });
        expect(result.approved).toBe(true);
        resolve();
      }, 10);
    });
  });
});
