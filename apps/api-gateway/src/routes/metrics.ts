import { Router } from 'express';
import { metrics } from '@cacti-bridge/core';
import { getConfig } from '@cacti-bridge/config';
import { TransferRepository } from '@cacti-bridge/persistence';
import { TransferStatus } from '@cacti-bridge/types';

export function createMetricsRoutes(transferRepo: TransferRepository): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const config = getConfig();
    if (!config.METRICS_ENABLED) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Metrics disabled' } });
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

  router.get('/json', (_req, res) => {
    const config = getConfig();
    if (!config.METRICS_ENABLED) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Metrics disabled' } });
      return;
    }

    const allStatuses = Object.values(TransferStatus);
    const byStatus: Record<string, number> = {};
    for (const status of allStatuses) {
      const result = transferRepo.list({ status, limit: 1, offset: 0 });
      byStatus[status] = result.total;
    }

    res.json({
      transfersInitiated: metrics.transfersInitiated.get(),
      transfersCompleted: metrics.transfersCompleted.get(),
      transfersFailed: metrics.transfersFailed.get(),
      transfersRolledBack: metrics.transfersRolledBack.get(),
      transfersRetried: metrics.transfersRetried.get(),
      connectorErrors: metrics.connectorErrors.get(),
      verifierFailures: metrics.verifierFailures.get(),
      policyRejections: metrics.policyRejections.get(),
      transfersByStatus: byStatus,
    });
  });

  return router;
}
