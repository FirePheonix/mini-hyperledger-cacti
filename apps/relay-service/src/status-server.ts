import 'express-async-errors';
import express from 'express';
import { connectorRegistry, metrics } from '@cacti-bridge/core';
import { TransferRepository } from '@cacti-bridge/persistence';
import { TransferStatus } from '@cacti-bridge/types';
import { getConfig } from '@cacti-bridge/config';
import { createLogger } from '@cacti-bridge/logger';
import { RelayWorker } from './worker';

const logger = createLogger('relay:status-server');

export function createStatusServer(
  worker: RelayWorker,
  transferRepo: TransferRepository,
) {
  const app = express();
  const config = getConfig();

  app.get('/health', (_req, res) => {
    const statuses = connectorRegistry.getAllStatuses();
    const allConnected = statuses.every((s) => s.connected);
    res.status(allConnected ? 200 : 503).json({
      status: allConnected ? 'ok' : 'degraded',
      workerRunning: worker.isRunning(),
      connectors: statuses.map((s) => ({ ledgerId: s.ledgerId, connected: s.connected })),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/metrics', (_req, res) => {
    if (!config.METRICS_ENABLED) {
      res.status(404).send('Metrics disabled');
      return;
    }

    const allStatuses = Object.values(TransferStatus);
    for (const status of allStatuses) {
      const result = transferRepo.list({ status, limit: 1, offset: 0 });
      metrics.transfersByStatus[status].set(result.total);
    }

    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(metrics.toPrometheusText());
  });

  app.get('/status', (_req, res) => {
    const pending = transferRepo.findPending();
    res.json({
      workerRunning: worker.isRunning(),
      pendingTransfers: pending.length,
      transfers: pending.map((t) => ({
        id: t.id,
        status: t.status,
        retryCount: t.retryCount,
        sourceLedger: t.sourceLedger,
        targetLedger: t.targetLedger,
        createdAt: t.createdAt,
      })),
    });
  });

  const server = app.listen(config.RELAY_PORT, () => {
    logger.info({ port: config.RELAY_PORT }, 'Relay status server started');
  });

  return server;
}
