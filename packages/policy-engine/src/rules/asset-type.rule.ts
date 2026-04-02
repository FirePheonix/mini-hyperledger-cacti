import { PolicyEvaluationContext } from '@cacti-bridge/types';

export interface AssetTypeConfig {
  allowedTypes: string[];
}

export function evaluateAssetType(
  ctx: PolicyEvaluationContext,
  config: AssetTypeConfig,
): { approved: boolean; reason?: string } {
  if (config.allowedTypes.includes('*')) {
    return { approved: true };
  }

  if (config.allowedTypes.includes(ctx.assetType)) {
    return { approved: true };
  }

  return {
    approved: false,
    reason: `Asset type '${ctx.assetType}' is not permitted. Allowed: ${config.allowedTypes.join(', ')}`,
  };
}
