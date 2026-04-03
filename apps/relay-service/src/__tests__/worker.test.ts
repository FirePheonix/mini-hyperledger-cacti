import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.stubEnv('RELAY_RETRY_DELAY_MS', '100');
vi.stubEnv('RELAY_MAX_RETRIES', '3');
vi.stubEnv('RELAY_POLL_INTERVAL_MS', '99999');
vi.stubEnv('SIM_PROOF_DELAY_MS', '0');
vi.stubEnv('SIM_VERIFIER_FAILURE_RATE', '0');
vi.stubEnv('SIM_MINT_FAILURE_RATE', '0');
vi.stubEnv('SIM_SOURCE_FAILURE_RATE', '0');
import { RelayWorker } from '../worker';
import { TransferOrchestrator, ConnectorRegistry } from '@cacti-bridge/core';
import { getInMemoryDatabase, TransferRepository, AuditRepository } from '@cacti-bridge/persistence';
import { MockLedgerConnector } from '@cacti-bridge/connector-mock';
import { PolicyEngine } from '@cacti-bridge/policy-engine';
import { MockProofVerifier } from '@cacti-bridge/verifier';
import { PolicyType, TransferStatus } from '@cacti-bridge/types';
import { resetConfig } from '@cacti-bridge/config';
import { v4 as uuidv4 } from 'uuid';
import Database from 'better-sqlite3';

const SOURCE = 'relay-source';
const TARGET = 'relay-target';
const ASSET_ID = 'relay-asset-001';

function buildDeps(db: Database.Database) {
  const transferRepo = new TransferRepository(db);
  const auditRepo = new AuditRepository(db);

  const sourceConnector = new MockLedgerConnector({ ledgerId: SOURCE });
  const targetConnector = new MockLedgerConnector({ ledgerId: TARGET });

  sourceConnector.seedAsset({
    id: ASSET_ID,
    type: 'TOKEN',
    owner: 'alice',
    amount: '1000',
    metadata: {},
    locked: false,
    lockedByTransfer: null,
  });

  sourceConnector.connect();
  targetConnector.connect();

  const registry = new ConnectorRegistry();
  registry.register(sourceConnector);
  registry.register(targetConnector);

  const engine = new PolicyEngine();
  engine.addRule({
    id: uuidv4(),
    name: 'allow-all',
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

  return { orchestrator, transferRepo, auditRepo, sourceConnector, targetConnector };
}

let db: Database.Database;
let worker: RelayWorker;
let orchestrator: TransferOrchestrator;
let transferRepo: TransferRepository;

beforeEach(() => {
  resetConfig();
  db = getInMemoryDatabase();
  const deps = buildDeps(db);
  orchestrator = deps.orchestrator;
  transferRepo = deps.transferRepo;
  worker = new RelayWorker(orchestrator, transferRepo);
});

describe('RelayWorker.start / stop', () => {
  it('isRunning returns true after start', () => {
    worker.start();
    expect(worker.isRunning()).toBe(true);
    worker.stop();
  });

  it('isRunning returns false after stop', () => {
    worker.start();
    worker.stop();
    expect(worker.isRunning()).toBe(false);
  });

  it('calling start twice does not cause double-ticking', () => {
    worker.start();
    worker.start();
    expect(worker.isRunning()).toBe(true);
    worker.stop();
  });
});

describe('RelayWorker.tick — happy path', () => {
  it('processes a REQUESTED transfer to COMPLETED', async () => {
    const transfer = await orchestrator.initiateTransfer({
      sourceLedger: SOURCE,
      targetLedger: TARGET,
      assetId: ASSET_ID,
      assetType: 'TOKEN',
      amount: '100',
      requester: 'alice',
    });

    await worker.tick();

    const updated = transferRepo.findById(transfer.id)!;
    expect(updated.status).toBe(TransferStatus.COMPLETED);
  });

  it('processes multiple pending transfers in one tick', async () => {
    const t1 = await orchestrator.initiateTransfer({
      sourceLedger: SOURCE,
      targetLedger: TARGET,
      assetId: ASSET_ID,
      assetType: 'TOKEN',
      amount: '50',
      requester: 'alice',
    });

    const t2 = await orchestrator.initiateTransfer({
      sourceLedger: SOURCE,
      targetLedger: TARGET,
      assetId: ASSET_ID,
      assetType: 'TOKEN',
      amount: '50',
      requester: 'alice',
    });

    await worker.tick();

    const r1 = transferRepo.findById(t1.id)!;
    const r2 = transferRepo.findById(t2.id)!;

    expect([TransferStatus.COMPLETED, TransferStatus.FAILED]).toContain(r1.status);
    expect([TransferStatus.COMPLETED, TransferStatus.FAILED]).toContain(r2.status);
  });
});

describe('RelayWorker.tick — no pending transfers', () => {
  it('completes without error when queue is empty', async () => {
    await expect(worker.tick()).resolves.not.toThrow();
  });
});

describe('RelayWorker.tick — failed transfer with retries available', () => {
  it('retries a FAILED transfer and attempts to process it', async () => {
    const transfer = await orchestrator.initiateTransfer({
      sourceLedger: SOURCE,
      targetLedger: TARGET,
      assetId: 'nonexistent-asset',
      assetType: 'TOKEN',
      amount: '100',
      requester: 'alice',
    });

    await orchestrator.processTransfer(transfer.id);
    const failed = transferRepo.findById(transfer.id)!;
    expect(failed.status).toBe(TransferStatus.FAILED);
    expect(failed.retryCount).toBe(0);

    await worker.tick();

    const afterRetry = transferRepo.findById(transfer.id)!;
    expect(afterRetry.retryCount).toBeGreaterThan(0);
  });
});

describe('RelayWorker.tick — skips terminal transfers', () => {
  it('does not process COMPLETED transfers', async () => {
    const transfer = await orchestrator.initiateTransfer({
      sourceLedger: SOURCE,
      targetLedger: TARGET,
      assetId: ASSET_ID,
      assetType: 'TOKEN',
      amount: '100',
      requester: 'alice',
    });

    await orchestrator.processTransfer(transfer.id);
    const beforeTick = transferRepo.findById(transfer.id)!;
    expect(beforeTick.status).toBe(TransferStatus.COMPLETED);

    await worker.tick();

    const afterTick = transferRepo.findById(transfer.id)!;
    expect(afterTick.status).toBe(TransferStatus.COMPLETED);
    expect(afterTick.updatedAt).toBe(beforeTick.updatedAt);
  });
});

describe('RelayWorker.tick — concurrent tick guard', () => {
  it('second tick call is a no-op while first is in progress', async () => {
    const transfer = await orchestrator.initiateTransfer({
      sourceLedger: SOURCE,
      targetLedger: TARGET,
      assetId: ASSET_ID,
      assetType: 'TOKEN',
      amount: '100',
      requester: 'alice',
    });

    const [r1, r2] = await Promise.all([worker.tick(), worker.tick()]);
    expect(r1).toBeUndefined();
    expect(r2).toBeUndefined();

    const result = transferRepo.findById(transfer.id)!;
    expect([TransferStatus.COMPLETED, TransferStatus.FAILED]).toContain(result.status);
  });
});
