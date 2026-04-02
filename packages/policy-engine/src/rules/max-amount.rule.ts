import { PolicyEvaluationContext } from '@cacti-bridge/types';

export interface MaxAmountConfig {
  maxAmount: number;
}

export function evaluateMaxAmount(
  ctx: PolicyEvaluationContext,
  config: MaxAmountConfig,
): { approved: boolean; reason?: string } {
  const amount = parseFloat(ctx.amount);

  if (isNaN(amount)) {
    return { approved: false, reason: `Invalid amount value: '${ctx.amount}'` };
  }

  if (amount > config.maxAmount) {
    return {
      approved: false,
      reason: `Transfer amount ${amount} exceeds maximum allowed ${config.maxAmount}`,
    };
  }

  return { approved: true };
}
