import { v4 as uuidv4 } from 'uuid';
import {
  IPolicyEngine,
  PolicyRule,
  PolicyType,
  PolicyEvaluationContext,
  PolicyDecision,
} from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';
import { evaluateAllowedPairs, AllowedPairsConfig } from './rules/allowed-pairs.rule';
import { evaluateMaxAmount, MaxAmountConfig } from './rules/max-amount.rule';
import { evaluateAssetType, AssetTypeConfig } from './rules/asset-type.rule';
import { evaluateCallerAuth, CallerAuthConfig } from './rules/caller-auth.rule';
import { evaluateRateLimit, RateLimitConfig } from './rules/rate-limit.rule';

const logger = createLogger('policy-engine');

type RuleResult = { approved: boolean; reason?: string };

export class PolicyEngine implements IPolicyEngine {
  private rules: PolicyRule[] = [];

  addRule(rule: PolicyRule): void {
    this.rules.push(rule);
    this.rules.sort((a, b) => a.priority - b.priority);
    logger.debug({ ruleId: rule.id, type: rule.type }, 'Policy rule added');
  }

  removeRule(ruleId: string): void {
    this.rules = this.rules.filter((r) => r.id !== ruleId);
  }

  getRules(): PolicyRule[] {
    return [...this.rules];
  }

  async evaluate(ctx: PolicyEvaluationContext): Promise<PolicyDecision> {
    const enabledRules = this.rules.filter((r) => r.enabled);
    const appliedRules: string[] = [];

    for (const rule of enabledRules) {
      const result = this.evaluateRule(rule, ctx);
      appliedRules.push(rule.id);

      if (!result.approved) {
        logger.warn(
          { transferId: ctx.transferId, ruleId: rule.id, reason: result.reason },
          'Policy rule denied transfer',
        );
        return {
          approved: false,
          policyId: uuidv4(),
          reason: result.reason,
          evaluatedAt: new Date().toISOString(),
          appliedRules,
        };
      }
    }

    logger.debug({ transferId: ctx.transferId, rulesApplied: appliedRules.length }, 'Policy approved');
    return {
      approved: true,
      policyId: uuidv4(),
      evaluatedAt: new Date().toISOString(),
      appliedRules,
    };
  }

  private evaluateRule(rule: PolicyRule, ctx: PolicyEvaluationContext): RuleResult {
    switch (rule.type) {
      case PolicyType.ALLOWED_PAIRS:
        return evaluateAllowedPairs(ctx, rule.config as unknown as AllowedPairsConfig);

      case PolicyType.MAX_AMOUNT:
        return evaluateMaxAmount(ctx, rule.config as unknown as MaxAmountConfig);

      case PolicyType.ASSET_TYPE:
        return evaluateAssetType(ctx, rule.config as unknown as AssetTypeConfig);

      case PolicyType.CALLER_AUTH:
        return evaluateCallerAuth(ctx, rule.config as unknown as CallerAuthConfig);

      case PolicyType.RATE_LIMIT:
        return evaluateRateLimit(ctx, rule.config as unknown as RateLimitConfig);

      default:
        logger.warn({ ruleType: rule.type }, 'Unknown policy rule type, skipping');
        return { approved: true };
    }
  }
}
