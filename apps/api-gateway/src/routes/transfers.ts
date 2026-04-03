import { Router } from 'express';
import { z } from 'zod';
import { TransferOrchestrator } from '@cacti-bridge/core';
import { AuditRepository } from '@cacti-bridge/persistence';
import { TransferStatus, TransferNotFoundError } from '@cacti-bridge/types';
import { validateBody, validateQuery } from '../middleware/validate';

const CreateTransferSchema = z.object({
  sourceLedger: z.string().min(1),
  targetLedger: z.string().min(1),
  assetId: z.string().min(1),
  assetType: z.string().min(1),
  amount: z.string().regex(/^\d+(\.\d+)?$/, 'Amount must be a positive number string'),
  requester: z.string().min(1),
  correlationId: z.string().optional(),
});

const ListTransfersSchema = z.object({
  status: z.nativeEnum(TransferStatus).or(z.literal('ALL')).optional(),
  sourceLedger: z.string().optional(),
  targetLedger: z.string().optional(),
  requester: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export function createTransferRoutes(
  orchestrator: TransferOrchestrator,
  auditRepo: AuditRepository,
): Router {
  const router = Router();

  router.post('/', validateBody(CreateTransferSchema), async (req, res) => {
    const transfer = await orchestrator.initiateTransfer(req.body);
    res.status(201).json({ data: transfer });
  });

  router.get('/', validateQuery(ListTransfersSchema), async (req, res) => {
    const query = req.query as unknown as z.infer<typeof ListTransfersSchema>;
    const result = orchestrator.listTransfers({
      status: query.status as TransferStatus | undefined,
      sourceLedger: query.sourceLedger,
      targetLedger: query.targetLedger,
      requester: query.requester,
      limit: query.limit,
      offset: query.offset,
    });
    res.json({ data: result });
  });

  router.get('/:id', async (req, res) => {
    const transfer = orchestrator.getTransfer(req.params.id);
    if (!transfer) throw new TransferNotFoundError(req.params.id);
    res.json({ data: transfer });
  });

  router.get('/:id/audit', async (req, res) => {
    const trail = orchestrator.getAuditTrail(req.params.id);
    res.json({ data: trail });
  });

  router.post('/:id/retry', async (req, res) => {
    const transfer = await orchestrator.retryTransfer(req.params.id);
    res.json({ data: transfer });
  });

  router.post('/:id/rollback', async (req, res) => {
    const transfer = await orchestrator.rollbackTransfer(req.params.id);
    res.json({ data: transfer });
  });

  router.post('/:id/process', async (req, res) => {
    const transfer = await orchestrator.processTransfer(req.params.id);
    res.json({ data: transfer });
  });

  return router;
}
