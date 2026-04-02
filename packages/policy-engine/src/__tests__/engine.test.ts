import { describe, it, expect, beforeEach } from 'vitest';
import { PolicyEngine } from '../engine';
import { PolicyType, PolicyEvaluationContext } from '@cacti-bridge/types';
import { v4 as uuidv4 } from 'uuid';

const baseCtx: PolicyEvaluationContext = {
  transferId: 'txn-001',
  sourceLedger: 'ethereum-mainnet',
  targetLedger: 'fabric-network-1',
  assetId: 'asset-001',
  assetType: 'ETH',
  amount: '100',
  requester: '0xAlice',
};

function makeRule(type: PolicyType, config: Record<string, unknown>, priority = 10) {
  return {
    id: uuidv4(),
    name: `Test ${type} rule`,
    type,
    config,
    enabled: true,
    priority,
  };
}

let engine: PolicyEngine;

beforeEach(() => {
  engine = new PolicyEngine();
});

describe('PolicyEngine with no rules', () => {
  it('approves when no rules are registered', async () => {
    const decision = await engine.evaluate(baseCtx);
    expect(decision.approved).toBe(true);
    expect(decision.appliedRules).toHaveLength(0);
  });
});

describe('PolicyEngine with a single passing rule', () => {
  it('approves and lists the applied rule', async () => {
    const rule = makeRule(PolicyType.ALLOWED_PAIRS, {
      pairs: ['ethereum-mainnet:fabric-network-1'],
    });
    engine.addRule(rule);

    const decision = await engine.evaluate(baseCtx);
    expect(decision.approved).toBe(true);
    expect(decision.appliedRules).toContain(rule.id);
  });
});

describe('PolicyEngine with a single failing rule', () => {
  it('denies and includes reason', async () => {
    engine.addRule(
      makeRule(PolicyType.MAX_AMOUNT, { maxAmount: 50 }),
    );

    const decision = await engine.evaluate(baseCtx);
    expect(decision.approved).toBe(false);
    expect(decision.reason).toContain('100');
    expect(decision.reason).toContain('50');
  });
});

describe('PolicyEngine rule priority ordering', () => {
  it('evaluates lower priority number first and short-circuits', async () => {
    const rule1 = makeRule(PolicyType.CALLER_AUTH, { allowedCallers: ['0xBob'] }, 5);
    const rule2 = makeRule(PolicyType.MAX_AMOUNT, { maxAmount: 50 }, 10);
    engine.addRule(rule2);
    engine.addRule(rule1);

    const decision = await engine.evaluate(baseCtx);
    expect(decision.approved).toBe(false);
    expect(decision.reason).toContain('0xAlice');
    expect(decision.appliedRules).toHaveLength(1);
    expect(decision.appliedRules[0]).toBe(rule1.id);
  });

  it('applies all rules when all pass', async () => {
    engine.addRule(makeRule(PolicyType.ALLOWED_PAIRS, { pairs: ['*'] }, 10));
    engine.addRule(makeRule(PolicyType.MAX_AMOUNT, { maxAmount: 1000 }, 20));
    engine.addRule(makeRule(PolicyType.ASSET_TYPE, { allowedTypes: ['ETH'] }, 30));

    const decision = await engine.evaluate(baseCtx);
    expect(decision.approved).toBe(true);
    expect(decision.appliedRules).toHaveLength(3);
  });
});

describe('PolicyEngine disabled rules', () => {
  it('skips disabled rules', async () => {
    engine.addRule({
      id: uuidv4(),
      name: 'Disabled denial',
      type: PolicyType.MAX_AMOUNT,
      config: { maxAmount: 1 },
      enabled: false,
      priority: 10,
    });

    const decision = await engine.evaluate(baseCtx);
    expect(decision.approved).toBe(true);
  });
});

describe('PolicyEngine.removeRule', () => {
  it('removes a rule so it no longer applies', async () => {
    const rule = makeRule(PolicyType.MAX_AMOUNT, { maxAmount: 1 });
    engine.addRule(rule);

    const before = await engine.evaluate(baseCtx);
    expect(before.approved).toBe(false);

    engine.removeRule(rule.id);

    const after = await engine.evaluate(baseCtx);
    expect(after.approved).toBe(true);
  });
});

describe('PolicyEngine.getRules', () => {
  it('returns a copy of the rules array', () => {
    engine.addRule(makeRule(PolicyType.ALLOWED_PAIRS, { pairs: ['*'] }));
    engine.addRule(makeRule(PolicyType.MAX_AMOUNT, { maxAmount: 1000 }));

    const rules = engine.getRules();
    expect(rules).toHaveLength(2);
    rules.push(makeRule(PolicyType.ASSET_TYPE, { allowedTypes: ['*'] }));
    expect(engine.getRules()).toHaveLength(2);
  });
});

describe('PolicyEngine decision shape', () => {
  it('always includes policyId, evaluatedAt, and appliedRules', async () => {
    const decision = await engine.evaluate(baseCtx);
    expect(decision.policyId).toBeTruthy();
    expect(decision.evaluatedAt).toBeTruthy();
    expect(Array.isArray(decision.appliedRules)).toBe(true);
  });
});
