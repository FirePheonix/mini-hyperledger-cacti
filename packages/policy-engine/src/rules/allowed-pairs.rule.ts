import { PolicyEvaluationContext } from '@cacti-bridge/types';

export interface AllowedPairsConfig {
  pairs: string[];
}

export function evaluateAllowedPairs(
  ctx: PolicyEvaluationContext,
  config: AllowedPairsConfig,
): { approved: boolean; reason?: string } {
  if (config.pairs.includes('*')) {
    return { approved: true };
  }

  const pair = `${ctx.sourceLedger}:${ctx.targetLedger}`;
  if (config.pairs.includes(pair)) {
    return { approved: true };
  }

  return {
    approved: false,
    reason: `Ledger pair '${pair}' is not in the allowed list`,
  };
}
