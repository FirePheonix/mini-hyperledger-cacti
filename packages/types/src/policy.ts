export enum PolicyType {
  ALLOWED_PAIRS = 'ALLOWED_PAIRS',
  MAX_AMOUNT = 'MAX_AMOUNT',
  ASSET_TYPE = 'ASSET_TYPE',
  CALLER_AUTH = 'CALLER_AUTH',
  RATE_LIMIT = 'RATE_LIMIT',
}

export interface PolicyRule {
  id: string;
  name: string;
  type: PolicyType;
  config: Record<string, unknown>;
  enabled: boolean;
  priority: number;
}

export interface PolicyEvaluationContext {
  transferId: string;
  sourceLedger: string;
  targetLedger: string;
  assetId: string;
  assetType: string;
  amount: string;
  requester: string;
}

export interface PolicyDecision {
  approved: boolean;
  policyId: string;
  reason?: string;
  evaluatedAt: string;
  appliedRules: string[];
}

export interface IPolicyEngine {
  evaluate(context: PolicyEvaluationContext): Promise<PolicyDecision>;
  addRule(rule: PolicyRule): void;
  removeRule(ruleId: string): void;
  getRules(): PolicyRule[];
}
