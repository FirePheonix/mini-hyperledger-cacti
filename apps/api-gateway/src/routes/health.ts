import { Router } from 'express';
import { ConnectorRegistry, connectorRegistry as defaultRegistry } from '@cacti-bridge/core';

const startTime = Date.now();

export function createHealthRoutes(registry: ConnectorRegistry = defaultRegistry): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const statuses = registry.getAllStatuses();
    const allConnected = statuses.every((s) => s.connected);

    res.status(allConnected ? 200 : 503).json({
      status: allConnected ? 'ok' : 'degraded',
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      connectors: statuses.map((s) => ({
        ledgerId: s.ledgerId,
        type: s.ledgerType,
        connected: s.connected,
      })),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/live', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/ready', (_req, res) => {
    const statuses = registry.getAllStatuses();
    const allConnected = statuses.every((s) => s.connected);
    res.status(allConnected ? 200 : 503).json({
      status: allConnected ? 'ready' : 'not-ready',
    });
  });

  return router;
}
