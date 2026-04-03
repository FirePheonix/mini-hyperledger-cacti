import { describe, it, expect, beforeEach } from 'vitest';
import { getInMemoryDatabase } from '../database';
import { TransferRepository } from '../transfer-repository';
import { TransferStatus } from '@cacti-bridge/types';
import Database from 'better-sqlite3';

let db: Database.Database;
let repo: TransferRepository;

const baseRequest = {
  sourceLedger: 'ethereum-mainnet',
  targetLedger: 'fabric-network-1',
  assetId: 'asset-001',
  assetType: 'ETH',
  amount: '100',
  requester: '0xAlice',
};

beforeEach(() => {
  db = getInMemoryDatabase();
  repo = new TransferRepository(db);
});

describe('TransferRepository.create', () => {
  it('creates a transfer with REQUESTED status', () => {
    const t = repo.create(baseRequest);

    expect(t.id).toBeTruthy();
    expect(t.correlationId).toBeTruthy();
    expect(t.status).toBe(TransferStatus.REQUESTED);
    expect(t.sourceLedger).toBe('ethereum-mainnet');
    expect(t.targetLedger).toBe('fabric-network-1');
    expect(t.assetId).toBe('asset-001');
    expect(t.assetType).toBe('ETH');
    expect(t.amount).toBe('100');
    expect(t.requester).toBe('0xAlice');
    expect(t.proofId).toBeNull();
    expect(t.failureReason).toBeNull();
    expect(t.retryCount).toBe(0);
    expect(t.createdAt).toBeTruthy();
    expect(t.updatedAt).toBeTruthy();
  });

  it('uses provided correlationId when given', () => {
    const t = repo.create({ ...baseRequest, correlationId: 'my-correlation-id' });
    expect(t.correlationId).toBe('my-correlation-id');
  });

  it('generates a unique correlationId when not provided', () => {
    const t1 = repo.create(baseRequest);
    const t2 = repo.create(baseRequest);
    expect(t1.correlationId).not.toBe(t2.correlationId);
  });

  it('generates unique ids for each transfer', () => {
    const t1 = repo.create(baseRequest);
    const t2 = repo.create(baseRequest);
    expect(t1.id).not.toBe(t2.id);
  });
});

describe('TransferRepository.findById', () => {
  it('returns the transfer by id', () => {
    const created = repo.create(baseRequest);
    const found = repo.findById(created.id);
    expect(found).not.toBeNull();
    expect(found!.id).toBe(created.id);
  });

  it('returns null for unknown id', () => {
    expect(repo.findById('does-not-exist')).toBeNull();
  });
});

describe('TransferRepository.findByCorrelationId', () => {
  it('finds by correlationId', () => {
    const created = repo.create({ ...baseRequest, correlationId: 'corr-123' });
    const found = repo.findByCorrelationId('corr-123');
    expect(found).not.toBeNull();
    expect(found!.id).toBe(created.id);
  });

  it('returns null for unknown correlationId', () => {
    expect(repo.findByCorrelationId('ghost')).toBeNull();
  });
});

describe('TransferRepository.updateStatus', () => {
  it('updates status and updatedAt', async () => {
    const t = repo.create(baseRequest);
    await new Promise((r) => setTimeout(r, 5));
    const updated = repo.updateStatus(t.id, TransferStatus.POLICY_APPROVED);
    expect(updated.status).toBe(TransferStatus.POLICY_APPROVED);
    expect(updated.updatedAt).not.toBe(t.updatedAt);
  });

  it('updates optional fields when provided', () => {
    const t = repo.create(baseRequest);
    const updated = repo.updateStatus(t.id, TransferStatus.PROOF_GENERATED, {
      proofId: 'proof-abc',
      policyDecision: 'approved',
    });
    expect(updated.proofId).toBe('proof-abc');
    expect(updated.policyDecision).toBe('approved');
  });

  it('sets failureReason on FAILED', () => {
    const t = repo.create(baseRequest);
    const updated = repo.updateStatus(t.id, TransferStatus.FAILED, {
      failureReason: 'verifier rejected proof',
    });
    expect(updated.failureReason).toBe('verifier rejected proof');
    expect(updated.status).toBe(TransferStatus.FAILED);
  });

  it('throws if transfer does not exist', () => {
    expect(() => repo.updateStatus('ghost-id', TransferStatus.FAILED)).toThrow();
  });
});

describe('TransferRepository.incrementRetry', () => {
  it('increments retryCount by 1', () => {
    const t = repo.create(baseRequest);
    expect(t.retryCount).toBe(0);
    const after1 = repo.incrementRetry(t.id);
    expect(after1.retryCount).toBe(1);
    const after2 = repo.incrementRetry(t.id);
    expect(after2.retryCount).toBe(2);
  });
});

describe('TransferRepository.list', () => {
  beforeEach(() => {
    repo.create(baseRequest);
    repo.create({ ...baseRequest, sourceLedger: 'fabric-network-1', targetLedger: 'ethereum-mainnet' });
    const t3 = repo.create({ ...baseRequest, requester: '0xBob' });
    repo.updateStatus(t3.id, TransferStatus.COMPLETED);
  });

  it('returns all transfers when no filter', () => {
    const result = repo.list();
    expect(result.total).toBe(3);
    expect(result.items).toHaveLength(3);
  });

  it('filters by status', () => {
    const result = repo.list({ status: TransferStatus.COMPLETED });
    expect(result.total).toBe(1);
    expect(result.items[0].status).toBe(TransferStatus.COMPLETED);
  });

  it('filters by sourceLedger', () => {
    const result = repo.list({ sourceLedger: 'fabric-network-1' });
    expect(result.total).toBe(1);
  });

  it('filters by requester', () => {
    const result = repo.list({ requester: '0xBob' });
    expect(result.total).toBe(1);
    expect(result.items[0].requester).toBe('0xBob');
  });

  it('respects limit and offset', () => {
    const page1 = repo.list({ limit: 2, offset: 0 });
    expect(page1.items).toHaveLength(2);
    expect(page1.total).toBe(3);

    const page2 = repo.list({ limit: 2, offset: 2 });
    expect(page2.items).toHaveLength(1);
    expect(page2.total).toBe(3);
  });
});

describe('TransferRepository.findPending', () => {
  it('returns only non-terminal transfers', () => {
    const t1 = repo.create(baseRequest);
    const t2 = repo.create(baseRequest);
    repo.updateStatus(t2.id, TransferStatus.COMPLETED);
    repo.create(baseRequest); // REQUESTED — also pending

    const pending = repo.findPending();
    const ids = pending.map((t) => t.id);
    expect(ids).toContain(t1.id);
    expect(ids).not.toContain(t2.id);
    expect(pending).toHaveLength(2);
  });
});

describe('TransferRepository.findByStatus', () => {
  it('returns all transfers in the given status', () => {
    const t1 = repo.create(baseRequest);
    repo.create(baseRequest); // stays REQUESTED
    repo.updateStatus(t1.id, TransferStatus.SOURCE_LOCKED);

    const locked = repo.findByStatus(TransferStatus.SOURCE_LOCKED);
    expect(locked).toHaveLength(1);
    expect(locked[0].id).toBe(t1.id);
  });
});

describe('TransferRepository.delete', () => {
  it('deletes an existing transfer', () => {
    const t = repo.create(baseRequest);
    expect(repo.delete(t.id)).toBe(true);
    expect(repo.findById(t.id)).toBeNull();
  });

  it('returns false for non-existent id', () => {
    expect(repo.delete('ghost')).toBe(false);
  });
});
