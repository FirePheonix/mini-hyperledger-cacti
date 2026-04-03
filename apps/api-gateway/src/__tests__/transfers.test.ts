import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp, validTransferBody } from './helpers/test-app';
import { TransferStatus } from '@cacti-bridge/types';
import { Express } from 'express';
import { TransferOrchestrator } from '@cacti-bridge/core';

const PREFIX = '/api/v1';

let app: Express;
let orchestrator: TransferOrchestrator;

beforeEach(() => {
  const built = buildTestApp();
  app = built.app;
  orchestrator = built.orchestrator;
});

describe('POST /transfers', () => {
  it('creates a transfer and returns 201 with REQUESTED status', async () => {
    const res = await request(app)
      .post(`${PREFIX}/transfers`)
      .send(validTransferBody)
      .expect(201);

    expect(res.body.data.status).toBe(TransferStatus.REQUESTED);
    expect(res.body.data.id).toBeTruthy();
    expect(res.body.data.correlationId).toBeTruthy();
    expect(res.body.data.sourceLedger).toBe(validTransferBody.sourceLedger);
    expect(res.body.data.targetLedger).toBe(validTransferBody.targetLedger);
  });

  it('returns 400 when required fields are missing', async () => {
    const res = await request(app)
      .post(`${PREFIX}/transfers`)
      .send({ sourceLedger: 'only-source' })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toBeDefined();
  });

  it('returns 400 when amount is not a valid number string', async () => {
    const res = await request(app)
      .post(`${PREFIX}/transfers`)
      .send({ ...validTransferBody, amount: 'not-a-number' })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('accepts optional correlationId', async () => {
    const res = await request(app)
      .post(`${PREFIX}/transfers`)
      .send({ ...validTransferBody, correlationId: 'my-corr-id' })
      .expect(201);

    expect(res.body.data.correlationId).toBe('my-corr-id');
  });
});

describe('GET /transfers', () => {
  beforeEach(async () => {
    await request(app).post(`${PREFIX}/transfers`).send(validTransferBody);
    await request(app).post(`${PREFIX}/transfers`).send(validTransferBody);
  });

  it('returns a paginated list of transfers', async () => {
    const res = await request(app).get(`${PREFIX}/transfers`).expect(200);

    expect(res.body.data.items).toHaveLength(2);
    expect(res.body.data.total).toBe(2);
    expect(res.body.data.limit).toBe(50);
    expect(res.body.data.offset).toBe(0);
  });

  it('respects limit and offset query params', async () => {
    const res = await request(app)
      .get(`${PREFIX}/transfers?limit=1&offset=0`)
      .expect(200);

    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.total).toBe(2);
  });

  it('filters by status', async () => {
    const createRes = await request(app).post(`${PREFIX}/transfers`).send(validTransferBody);
    await orchestrator.processTransfer(createRes.body.data.id);

    const res = await request(app)
      .get(`${PREFIX}/transfers?status=COMPLETED`)
      .expect(200);

    expect(res.body.data.items.every((t: { status: string }) => t.status === 'COMPLETED')).toBe(true);
  });

  it('returns 400 for invalid status query param', async () => {
    const res = await request(app)
      .get(`${PREFIX}/transfers?status=INVALID_STATUS`)
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /transfers/:id', () => {
  it('returns transfer by id', async () => {
    const created = await request(app)
      .post(`${PREFIX}/transfers`)
      .send(validTransferBody);

    const res = await request(app)
      .get(`${PREFIX}/transfers/${created.body.data.id}`)
      .expect(200);

    expect(res.body.data.id).toBe(created.body.data.id);
  });

  it('returns 404 for unknown id', async () => {
    const res = await request(app)
      .get(`${PREFIX}/transfers/nonexistent-id`)
      .expect(404);

    expect(res.body.error.code).toBe('TRANSFER_NOT_FOUND');
  });
});

describe('GET /transfers/:id/audit', () => {
  it('returns audit trail with at least one TRANSFER_REQUESTED event', async () => {
    const created = await request(app)
      .post(`${PREFIX}/transfers`)
      .send(validTransferBody);

    const res = await request(app)
      .get(`${PREFIX}/transfers/${created.body.data.id}/audit`)
      .expect(200);

    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0].type).toBe('transfer:requested');
  });

  it('returns 404 for unknown transfer', async () => {
    await request(app)
      .get(`${PREFIX}/transfers/ghost/audit`)
      .expect(404);
  });
});

describe('POST /transfers/:id/process', () => {
  it('processes a transfer to COMPLETED', async () => {
    const created = await request(app)
      .post(`${PREFIX}/transfers`)
      .send(validTransferBody);

    const res = await request(app)
      .post(`${PREFIX}/transfers/${created.body.data.id}/process`)
      .expect(200);

    expect(res.body.data.status).toBe(TransferStatus.COMPLETED);
  });
});

describe('POST /transfers/:id/retry', () => {
  it('resets a FAILED transfer to REQUESTED', async () => {
    const created = await request(app)
      .post(`${PREFIX}/transfers`)
      .send({ ...validTransferBody, assetId: 'nonexistent-asset' });

    await request(app)
      .post(`${PREFIX}/transfers/${created.body.data.id}/process`)
      .expect(200);

    const res = await request(app)
      .post(`${PREFIX}/transfers/${created.body.data.id}/retry`)
      .expect(200);

    expect(res.body.data.status).toBe(TransferStatus.REQUESTED);
    expect(res.body.data.retryCount).toBe(1);
  });

  it('returns 404 for unknown transfer', async () => {
    await request(app)
      .post(`${PREFIX}/transfers/ghost/retry`)
      .expect(404);
  });
});

describe('POST /transfers/:id/rollback', () => {
  it('rolls back a FAILED transfer', async () => {
    const created = await request(app)
      .post(`${PREFIX}/transfers`)
      .send({ ...validTransferBody, assetId: 'nonexistent-asset' });

    await request(app)
      .post(`${PREFIX}/transfers/${created.body.data.id}/process`);

    const res = await request(app)
      .post(`${PREFIX}/transfers/${created.body.data.id}/rollback`)
      .expect(200);

    expect(res.body.data.status).toBe(TransferStatus.ROLLED_BACK);
  });
});
