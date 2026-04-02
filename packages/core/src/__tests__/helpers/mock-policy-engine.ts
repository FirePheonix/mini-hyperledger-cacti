import {
  IPolicyEngine,
  PolicyRule,
  PolicyEvaluationContext,
  PolicyDecision,
} from '@cacti-bridge/types';
import { v4 as uuidv4 } from 'uuid';

export class MockPolicyEngine implements IPolicyEngine {
  private _approved = true;
  private _reason: string | undefined;

  setApproved(approved: boolean, reason?: string): void {
    this._approved = approved;
    this._reason = reason;
  }

  async evaluate(_ctx: PolicyEvaluationContext): Promise<PolicyDecision> {
    return {
      approved: this._approved,
      policyId: uuidv4(),
      reason: this._approved ? undefined : (this._reason ?? 'denied'),
      evaluatedAt: new Date().toISOString(),
      appliedRules: ['mock-rule'],
    };
  }

  addRule(_rule: PolicyRule): void {}
  removeRule(_ruleId: string): void {}
  getRules(): PolicyRule[] { return []; }
}
