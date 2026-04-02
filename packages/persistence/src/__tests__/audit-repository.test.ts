import { describe, it, expect, beforeEach } from 'vitest';
import { getInMemoryDatabase } from '../database';
import { TransferRepository } from '../transfer-repository';
import { AuditRepository } from '../audit-repository';
import Database from 'better-sqlite3';

let db: Database.Database;
let transferRepo: TransferRepository;
let auditRepo: AuditRepository;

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
  transferRepo = new TransferRepository(db);
  auditRepo = new AuditRepository(db);
});

describe('AuditRepository.create', () => {
  it('creates an audit event with generated id and timestamp', () => {
    const transfer = transferRepo.create(baseRequest);
    const event = auditRepo.create({
      transferId: transfer.id,
      type: 'transfer:requested',
      actor: 'system',
      metadata: { foo: 'bar' },
    });

    expect(event.id).toBeTruthy();
    expect(event.transferId).toBe(transfer.id);
    expect(event.type).toBe('transfer:requested');
    expect(event.actor).toBe('system');
    expect(event.timestamp).toBeTruthy();
    expect(event.metadata).toEqual({ foo: 'bar' });
  });

  it('defaults metadata to empty object when not provided', () => {
    const transfer = transferRepo.create(baseRequest);
    const event = auditRepo.create({
      transferId: transfer.id,
      type: 'transfer:requested',
      actor: 'system',
    });
    expect(event.metadata).toEqual({});
  });
});

describe('AuditRepository.findByTransferId', () => {
  it('returns events in chronological order', () => {
    const transfer = transferRepo.create(baseRequest);

    auditRepo.create({ transferId: transfer.id, type: 'transfer:requested', actor: 'api' });
    auditRepo.create({ transferId: transfer.id, type: 'transfer:policy-approved', actor: 'policy-engine' });
    auditRepo.create({ transferId: transfer.id, type: 'transfer:source-locked', actor: 'relay' });

    const events = auditRepo.findByTransferId(transfer.id);
    expect(events).toHaveLength(3);
    expect(events[0].type).toBe('transfer:requested');
    expect(events[1].type).toBe('transfer:policy-approved');
    expect(events[2].type).toBe('transfer:source-locked');
  });

  it('returns empty array for unknown transferId', () => {
    expect(auditRepo.findByTransferId('ghost')).toEqual([]);
  });

  it('only returns events for the given transferId', () => {
    const t1 = transferRepo.create(baseRequest);
    const t2 = transferRepo.create(baseRequest);

    auditRepo.create({ transferId: t1.id, type: 'transfer:requested', actor: 'api' });
    auditRepo.create({ transferId: t2.id, type: 'transfer:requested', actor: 'api' });

    expect(auditRepo.findByTransferId(t1.id)).toHaveLength(1);
    expect(auditRepo.findByTransferId(t2.id)).toHaveLength(1);
  });
});

describe('AuditRepository.findByType', () => {
  it('returns events matching the type', () => {
    const transfer = transferRepo.create(baseRequest);
    auditRepo.create({ transferId: transfer.id, type: 'transfer:requested', actor: 'api' });
    auditRepo.create({ transferId: transfer.id, type: 'transfer:failed', actor: 'relay' });
    auditRepo.create({ transferId: transfer.id, type: 'transfer:failed', actor: 'relay' });

    const failed = auditRepo.findByType('transfer:failed');
    expect(failed).toHaveLength(2);
    failed.forEach((e) => expect(e.type).toBe('transfer:failed'));
  });

  it('returns empty array for unknown type', () => {
    expect(auditRepo.findByType('nonexistent:event')).toEqual([]);
  });
});

describe('AuditRepository.findAll', () => {
  it('returns all events up to the limit', () => {
    const t = transferRepo.create(baseRequest);
    for (let i = 0; i < 5; i++) {
      auditRepo.create({ transferId: t.id, type: `event:${i}`, actor: 'test' });
    }
    const all = auditRepo.findAll(3, 0);
    expect(all).toHaveLength(3);
  });

  it('respects offset', () => {
    const t = transferRepo.create(baseRequest);
    for (let i = 0; i < 4; i++) {
      auditRepo.create({ transferId: t.id, type: `event:${i}`, actor: 'test' });
    }
    const page2 = auditRepo.findAll(10, 2);
    expect(page2).toHaveLength(2);
  });
});
