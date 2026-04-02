import { PolicyEvaluationContext } from '@cacti-bridge/types';

export interface CallerAuthConfig {
  allowedCallers: string[];
}

export function evaluateCallerAuth(
  ctx: PolicyEvaluationContext,
  config: CallerAuthConfig,
): { approved: boolean; reason?: string } {
  if (config.allowedCallers.includes('*')) {
    return { approved: true };
  }

  if (config.allowedCallers.includes(ctx.requester)) {
    return { approved: true };
  }

  return {
    approved: false,
    reason: `Caller '${ctx.requester}' is not authorized to initiate transfers`,
  };
}
