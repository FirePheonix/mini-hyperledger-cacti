import { Router } from 'express';
import { ConnectorRegistry, connectorRegistry as defaultRegistry } from '@cacti-bridge/core';
import { ConnectorNotFoundError } from '@cacti-bridge/types';

export function createConnectorRoutes(registry: ConnectorRegistry = defaultRegistry): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const statuses = registry.getAllStatuses();
    res.json({
      data: statuses,
      total: statuses.length,
    });
  });

  router.get('/:ledgerId', (req, res) => {
    const { ledgerId } = req.params;
    if (!registry.has(ledgerId)) {
      throw new ConnectorNotFoundError(ledgerId);
    }
    const connector = registry.get(ledgerId);
    res.json({ data: connector.getStatus() });
  });

  router.get('/:ledgerId/asset/:assetId', async (req, res) => {
    const { ledgerId, assetId } = req.params;
    if (!registry.has(ledgerId)) {
      throw new ConnectorNotFoundError(ledgerId);
    }
    const connector = registry.get(ledgerId);
    const asset = await connector.getAsset(assetId);
    if (!asset) {
      res.status(404).json({
        error: { code: 'ASSET_NOT_FOUND', message: `Asset '${assetId}' not found on '${ledgerId}'` },
      });
      return;
    }
    res.json({ data: asset });
  });

  return router;
}
