import { getInMemoryDatabase } from '@cacti-bridge/persistence';
import { TransferRepository, AuditRepository } from '@cacti-bridge/persistence';
import { ConnectorRegistry, TransferOrchestrator } from '@cacti-bridge/core';
import { MockLedgerConnector } from '@cacti-bridge/connector-mock';
import { PolicyEngine } from '@cacti-bridge/policy-engine';
import { MockProofVerifier } from '@cacti-bridge/verifier';
import { PolicyType } from '@cacti-bridge/types';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../../app';
import { Express } from 'express';

export const SOURCE_LEDGER = 'test-source';
export const TARGET_LEDGER = 'test-target';
export const ASSET_ID = 'test-asset-001';

export function buildTestApp(): {
  app: Express;
  orchestrator: TransferOrchestrator;
  sourceConnector: MockLedgerConnector;
  targetConnector: MockLedgerConnector;
} {
  const db = getInMemoryDatabase();
  const transferRepo = new TransferRepository(db);
  const auditRepo = new AuditRepository(db);

  const sourceConnector = new MockLedgerConnector({ ledgerId: SOURCE_LEDGER });
  const targetConnector = new MockLedgerConnector({ ledgerId: TARGET_LEDGER });

  sourceConnector.seedAsset({
    id: ASSET_ID,
    type: 'TOKEN',
    owner: 'alice',
    amount: '1000',
    metadata: {},
    locked: false,
    lockedByTransfer: null,
  });

  const registry = new ConnectorRegistry();
  registry.register(sourceConnector);
  registry.register(targetConnector);

  const engine = new PolicyEngine();
  engine.addRule({
    id: uuidv4(),
    name: 'Allow all pairs',
    type: PolicyType.ALLOWED_PAIRS,
    config: { pairs: ['*'] },
    enabled: true,
    priority: 10,
  });

  const verifier = new MockProofVerifier();
  const orchestrator = new TransferOrchestrator({
    transferRepo,
    auditRepo,
    connectorRegistry: registry,
    policyEngine: engine,
    verifier,
  });

  sourceConnector.connect();
  targetConnector.connect();

  const app = createApp({ orchestrator, transferRepo, auditRepo, registry });
  return { app, orchestrator, sourceConnector, targetConnector };
}

export const validTransferBody = {
  sourceLedger: SOURCE_LEDGER,
  targetLedger: TARGET_LEDGER,
  assetId: ASSET_ID,
  assetType: 'TOKEN',
  amount: '100',
  requester: 'alice',
};
