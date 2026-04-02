import { v4 as uuidv4 } from 'uuid';
import { PolicyType } from '@cacti-bridge/types';
import { getConfig } from '@cacti-bridge/config';
import { PolicyEngine } from './engine';

export function createPolicyEngineFromConfig(): PolicyEngine {
  const config = getConfig();
  const engine = new PolicyEngine();

  engine.addRule({
    id: uuidv4(),
    name: 'Allowed Ledger Pairs',
    type: PolicyType.ALLOWED_PAIRS,
    config: { pairs: config.POLICY_ALLOWED_PAIRS },
    enabled: true,
    priority: 10,
  });

  engine.addRule({
    id: uuidv4(),
    name: 'Max Transfer Amount',
    type: PolicyType.MAX_AMOUNT,
    config: { maxAmount: config.POLICY_MAX_TRANSFER_AMOUNT },
    enabled: true,
    priority: 20,
  });

  engine.addRule({
    id: uuidv4(),
    name: 'Allowed Asset Types',
    type: PolicyType.ASSET_TYPE,
    config: { allowedTypes: config.POLICY_ALLOWED_ASSET_TYPES },
    enabled: true,
    priority: 30,
  });

  engine.addRule({
    id: uuidv4(),
    name: 'Caller Authorization',
    type: PolicyType.CALLER_AUTH,
    config: { allowedCallers: config.POLICY_ALLOWED_CALLERS },
    enabled: true,
    priority: 40,
  });

  return engine;
}
