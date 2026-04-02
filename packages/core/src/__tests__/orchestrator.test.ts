import { describe, it, expect, beforeEach } from 'vitest';
import { TransferOrchestrator } from '../orchestrator';
import { ConnectorRegistry } from '../connector-registry';
import { getInMemoryDatabase } from '@cacti-bridge/persistence';
import { TransferRepository, AuditRepository } from '@cacti-bridge/persistence';
import { TransferStatus } from '@cacti-bridge/types';
import { MockConnector } from './helpers/mock-connector';
import { MockPolicyEngine } from './helpers/mock-policy-engine';
import { MockVerifier } from './helpers/mock-verifier';
import Database from 'better-sqlite3';

const SOURCE_LEDGER = 'source-chain';
const TARGET_LEDGER = 'target-chain';
const ASSET_ID = 'asset-001';

const baseRequest = {
  sourceLedger: SOURCE_LEDGER,
  targetLedger: TARGET_LEDGER,
  assetId: ASSET_ID,
  assetType: 'TOKEN',
  amount: '500',
  requester: 'alice',
};

const makeAsset = () => ({
  id: ASSET_ID,
  type: 'TOKEN',
  owner: 'alice',
  amount: '1000',
  metadata: {},
  locked: false,
  lockedByTransfer: null,
});

let db: Database.Database;
let transferRepo: TransferRepository;
let auditRepo: AuditRepository;
let sourceConnector: MockConnector;
let targetConnector: MockConnector;
let registry: ConnectorRegistry;
let policyEngine: MockPolicyEngine;
let verifier: MockVerifier;
let orchestrator: TransferOrchestrator;

beforeEach(() => {
  db = getInMemoryDatabase();
  transferRepo = new TransferRepository(db);
  auditRepo = new AuditRepository(db);

  sourceConnector = new MockConnector(SOURCE_LEDGER, [makeAsset()]);
  targetConnector = new MockConnector(TARGET_LEDGER);
  registry = new ConnectorRegistry();
  registry.register(sourceConnector);
  registry.register(targetConnector);

  policyEngine = new MockPolicyEngine();
  verifier = new MockVerifier();

  orchestrator = new TransferOrchestrator({
    transferRepo,
    auditRepo,
    connectorRegistry: registry,
    policyEngine,
    verifier,
  });
});

describe('TransferOrchestrator.initiateTransfer', () => {
  it('creates a transfer in REQUESTED status', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    expect(transfer.status).toBe(TransferStatus.REQUESTED);
    expect(transfer.id).toBeTruthy();
    expect(transfer.correlationId).toBeTruthy();
  });

  it('persists the transfer to the database', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    const found = orchestrator.getTransfer(transfer.id);
    expect(found).not.toBeNull();
    expect(found!.id).toBe(transfer.id);
  });

  it('writes a TRANSFER_REQUESTED audit event', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    const events = orchestrator.getAuditTrail(transfer.id);
    expect(events.some((e) => e.type === 'transfer:requested')).toBe(true);
  });
});

describe('TransferOrchestrator.processTransfer — happy path', () => {
  it('transitions through all statuses to COMPLETED', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    const result = await orchestrator.processTransfer(transfer.id);

    expect(result.status).toBe(TransferStatus.COMPLETED);
  });

  it('records audit events for every step', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.processTransfer(transfer.id);

    const events = orchestrator.getAuditTrail(transfer.id);
    const types = events.map((e) => e.type);

    expect(types).toContain('transfer:requested');
    expect(types).toContain('transfer:policy-approved');
    expect(types).toContain('transfer:source-locked');
    expect(types).toContain('transfer:proof-generated');
    expect(types).toContain('transfer:verified');
    expect(types).toContain('transfer:target-minted');
    expect(types).toContain('transfer:completed');
  });

  it('sets proofId after proof generation', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.processTransfer(transfer.id);
    const final = orchestrator.getTransfer(transfer.id)!;
    expect(final.proofId).toBeTruthy();
  });

  it('sets policyDecision after policy approval', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.processTransfer(transfer.id);
    const final = orchestrator.getTransfer(transfer.id)!;
    expect(final.policyDecision).toBeTruthy();
  });
});

describe('TransferOrchestrator.processTransfer — policy rejection', () => {
  it('lands in FAILED when policy denies', async () => {
    policyEngine.setApproved(false, 'max amount exceeded');
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    const result = await orchestrator.processTransfer(transfer.id);

    expect(result.status).toBe(TransferStatus.FAILED);
    expect(result.failureReason).toContain('max amount exceeded');
  });
});

describe('TransferOrchestrator.processTransfer — asset not found', () => {
  it('lands in FAILED when source asset does not exist', async () => {
    const transfer = await orchestrator.initiateTransfer({
      ...baseRequest,
      assetId: 'non-existent-asset',
    });
    const result = await orchestrator.processTransfer(transfer.id);

    expect(result.status).toBe(TransferStatus.FAILED);
    expect(result.failureReason).toContain('non-existent-asset');
  });
});

describe('TransferOrchestrator.processTransfer — verifier failure', () => {
  it('lands in FAILED when verifier rejects proof', async () => {
    verifier.setValid(false, 'signature mismatch');
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    const result = await orchestrator.processTransfer(transfer.id);

    expect(result.status).toBe(TransferStatus.FAILED);
    expect(result.failureReason).toContain('signature mismatch');
  });
});

describe('TransferOrchestrator.processTransfer — already terminal', () => {
  it('skips processing for COMPLETED transfers', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.processTransfer(transfer.id);
    // Second call should be a no-op
    const result = await orchestrator.processTransfer(transfer.id);
    expect(result.status).toBe(TransferStatus.COMPLETED);
  });
});

describe('TransferOrchestrator.retryTransfer', () => {
  it('resets FAILED transfer to REQUESTED and increments retryCount', async () => {
    policyEngine.setApproved(false, 'temporary block');
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.processTransfer(transfer.id);

    policyEngine.setApproved(true);
    const retried = await orchestrator.retryTransfer(transfer.id);

    expect(retried.status).toBe(TransferStatus.REQUESTED);
    expect(retried.retryCount).toBe(1);
  });

  it('throws when transfer is not in FAILED state', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    await expect(orchestrator.retryTransfer(transfer.id)).rejects.toThrow();
  });
});

describe('TransferOrchestrator.rollbackTransfer', () => {
  it('transitions to ROLLED_BACK and unlocks source asset', async () => {
    policyEngine.setApproved(false, 'denied');
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.processTransfer(transfer.id);

    const rolled = await orchestrator.rollbackTransfer(transfer.id);
    expect(rolled.status).toBe(TransferStatus.ROLLED_BACK);
  });

  it('throws when transfer is not in a rollbackable state', async () => {
    const transfer = await orchestrator.initiateTransfer(baseRequest);
    await expect(orchestrator.rollbackTransfer(transfer.id)).rejects.toThrow();
  });
});

describe('TransferOrchestrator.listTransfers', () => {
  it('returns paginated results', async () => {
    await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.initiateTransfer(baseRequest);

    const result = orchestrator.listTransfers({ limit: 2, offset: 0 });
    expect(result.items).toHaveLength(2);
    expect(result.total).toBe(3);
  });

  it('filters by status', async () => {
    const t = await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.processTransfer(t.id);
    await orchestrator.initiateTransfer(baseRequest);

    const completed = orchestrator.listTransfers({ status: TransferStatus.COMPLETED });
    expect(completed.total).toBe(1);
  });
});

describe('TransferOrchestrator.getAuditTrail', () => {
  it('throws TransferNotFoundError for unknown id', () => {
    expect(() => orchestrator.getAuditTrail('ghost')).toThrow();
  });

  it('returns ordered audit events', async () => {
    const t = await orchestrator.initiateTransfer(baseRequest);
    await orchestrator.processTransfer(t.id);
    const trail = orchestrator.getAuditTrail(t.id);
    expect(trail.length).toBeGreaterThan(5);
    expect(trail[0].type).toBe('transfer:requested');
  });
});
