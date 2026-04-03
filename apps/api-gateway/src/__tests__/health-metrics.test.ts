import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/test-app';
import { Express } from 'express';

const PREFIX = '/api/v1';
let app: Express;

beforeEach(() => {
  ({ app } = buildTestApp());
});

describe('GET /health', () => {
  it('returns 200 with ok status when all connectors connected', async () => {
    const res = await request(app).get(`${PREFIX}/health`).expect(200);
    expect(res.body.status).toBe('ok');
    expect(Array.isArray(res.body.connectors)).toBe(true);
    expect(typeof res.body.uptimeSeconds).toBe('number');
    expect(res.body.timestamp).toBeTruthy();
  });
});

describe('GET /health/live', () => {
  it('always returns 200 ok', async () => {
    const res = await request(app).get(`${PREFIX}/health/live`).expect(200);
    expect(res.body.status).toBe('ok');
  });
});

describe('GET /health/ready', () => {
  it('returns 200 ready when connectors are connected', async () => {
    const res = await request(app).get(`${PREFIX}/health/ready`).expect(200);
    expect(res.body.status).toBe('ready');
  });
});

describe('GET /metrics', () => {
  it('returns prometheus text format', async () => {
    const res = await request(app).get(`${PREFIX}/metrics`).expect(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toContain('cacti_bridge_');
    expect(res.text).toContain('cacti_bridge_transfers_initiated_total');
  });
});

describe('GET /metrics/json', () => {
  it('returns metrics as JSON', async () => {
    const res = await request(app).get(`${PREFIX}/metrics/json`).expect(200);
    expect(typeof res.body.transfersInitiated).toBe('number');
    expect(typeof res.body.transfersCompleted).toBe('number');
    expect(typeof res.body.transfersByStatus).toBe('object');
  });
});

describe('GET /connectors', () => {
  it('returns list of connector statuses', async () => {
    const res = await request(app).get(`${PREFIX}/connectors`).expect(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(2);
    expect(res.body.data[0].ledgerId).toBeTruthy();
    expect(typeof res.body.data[0].connected).toBe('boolean');
  });
});

describe('GET /connectors/:ledgerId', () => {
  it('returns status for a known ledger', async () => {
    const res = await request(app)
      .get(`${PREFIX}/connectors/test-source`)
      .expect(200);

    expect(res.body.data.ledgerId).toBe('test-source');
  });

  it('returns 404 for unknown ledger', async () => {
    const res = await request(app)
      .get(`${PREFIX}/connectors/nonexistent`)
      .expect(404);

    expect(res.body.error.code).toBe('CONNECTOR_NOT_FOUND');
  });
});

describe('GET /connectors/:ledgerId/asset/:assetId', () => {
  it('returns asset details for known asset', async () => {
    const res = await request(app)
      .get(`${PREFIX}/connectors/test-source/asset/test-asset-001`)
      .expect(200);

    expect(res.body.data.id).toBe('test-asset-001');
    expect(res.body.data.type).toBe('TOKEN');
  });

  it('returns 404 for unknown asset', async () => {
    const res = await request(app)
      .get(`${PREFIX}/connectors/test-source/asset/ghost-asset`)
      .expect(404);

    expect(res.body.error.code).toBe('ASSET_NOT_FOUND');
  });
});

describe('GET /api/v1/openapi.json', () => {
  it('returns valid OpenAPI spec', async () => {
    const res = await request(app).get(`${PREFIX}/openapi.json`).expect(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.info.title).toContain('Cacti');
    expect(res.body.paths['/transfers']).toBeDefined();
  });
});
