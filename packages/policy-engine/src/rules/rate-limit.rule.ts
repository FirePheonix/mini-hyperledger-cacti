import { PolicyEvaluationContext } from '@cacti-bridge/types';

export interface RateLimitConfig {
  maxTransfersPerWindow: number;
  windowMs: number;
}

interface WindowEntry {
  count: number;
  windowStart: number;
}

const windows = new Map<string, WindowEntry>();

export function evaluateRateLimit(
  ctx: PolicyEvaluationContext,
  config: RateLimitConfig,
): { approved: boolean; reason?: string } {
  const key = `${ctx.requester}:${ctx.sourceLedger}:${ctx.targetLedger}`;
  const now = Date.now();

  const entry = windows.get(key);

  if (!entry || now - entry.windowStart > config.windowMs) {
    windows.set(key, { count: 1, windowStart: now });
    return { approved: true };
  }

  if (entry.count >= config.maxTransfersPerWindow) {
    const resetIn = Math.ceil((config.windowMs - (now - entry.windowStart)) / 1000);
    return {
      approved: false,
      reason: `Rate limit exceeded for '${ctx.requester}'. Resets in ${resetIn}s`,
    };
  }

  entry.count++;
  return { approved: true };
}

export function resetRateLimitWindows(): void {
  windows.clear();
}
