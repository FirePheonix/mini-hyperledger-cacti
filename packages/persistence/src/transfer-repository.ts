import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import {
  Transfer,
  TransferStatus,
  CreateTransferRequest,
  TransferListQuery,
  TransferListResult,
} from '@cacti-bridge/types';

interface TransferRow {
  id: string;
  correlation_id: string;
  source_ledger: string;
  target_ledger: string;
  asset_id: string;
  asset_type: string;
  amount: string;
  requester: string;
  status: string;
  proof_id: string | null;
  policy_decision: string | null;
  failure_reason: string | null;
  retry_count: number;
  created_at: string;
  updated_at: string;
}

function rowToTransfer(row: TransferRow): Transfer {
  return {
    id: row.id,
    correlationId: row.correlation_id,
    sourceLedger: row.source_ledger,
    targetLedger: row.target_ledger,
    assetId: row.asset_id,
    assetType: row.asset_type,
    amount: row.amount,
    requester: row.requester,
    status: row.status as TransferStatus,
    proofId: row.proof_id,
    policyDecision: row.policy_decision,
    failureReason: row.failure_reason,
    retryCount: row.retry_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class TransferRepository {
  constructor(private readonly db: Database.Database) {}

  create(req: CreateTransferRequest): Transfer {
    const now = new Date().toISOString();
    const transfer: Transfer = {
      id: uuidv4(),
      correlationId: req.correlationId ?? uuidv4(),
      sourceLedger: req.sourceLedger,
      targetLedger: req.targetLedger,
      assetId: req.assetId,
      assetType: req.assetType,
      amount: req.amount,
      requester: req.requester,
      status: TransferStatus.REQUESTED,
      proofId: null,
      policyDecision: null,
      failureReason: null,
      retryCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.db
      .prepare(
        `INSERT INTO transfers (
          id, correlation_id, source_ledger, target_ledger,
          asset_id, asset_type, amount, requester, status,
          proof_id, policy_decision, failure_reason, retry_count,
          created_at, updated_at
        ) VALUES (
          @id, @correlationId, @sourceLedger, @targetLedger,
          @assetId, @assetType, @amount, @requester, @status,
          @proofId, @policyDecision, @failureReason, @retryCount,
          @createdAt, @updatedAt
        )`,
      )
      .run({
        id: transfer.id,
        correlationId: transfer.correlationId,
        sourceLedger: transfer.sourceLedger,
        targetLedger: transfer.targetLedger,
        assetId: transfer.assetId,
        assetType: transfer.assetType,
        amount: transfer.amount,
        requester: transfer.requester,
        status: transfer.status,
        proofId: transfer.proofId,
        policyDecision: transfer.policyDecision,
        failureReason: transfer.failureReason,
        retryCount: transfer.retryCount,
        createdAt: transfer.createdAt,
        updatedAt: transfer.updatedAt,
      });

    return transfer;
  }

  findById(id: string): Transfer | null {
    const row = this.db
      .prepare('SELECT * FROM transfers WHERE id = ?')
      .get(id) as TransferRow | undefined;
    return row ? rowToTransfer(row) : null;
  }

  findByCorrelationId(correlationId: string): Transfer | null {
    const row = this.db
      .prepare('SELECT * FROM transfers WHERE correlation_id = ?')
      .get(correlationId) as TransferRow | undefined;
    return row ? rowToTransfer(row) : null;
  }

  updateStatus(
    id: string,
    status: TransferStatus,
    extra?: Partial<Pick<Transfer, 'proofId' | 'policyDecision' | 'failureReason' | 'retryCount'>>,
  ): Transfer {
    const now = new Date().toISOString();

    const fields: string[] = ['status = @status', 'updated_at = @updatedAt'];
    const params: Record<string, unknown> = { id, status, updatedAt: now };

    if (extra?.proofId !== undefined) {
      fields.push('proof_id = @proofId');
      params.proofId = extra.proofId;
    }
    if (extra?.policyDecision !== undefined) {
      fields.push('policy_decision = @policyDecision');
      params.policyDecision = extra.policyDecision;
    }
    if (extra?.failureReason !== undefined) {
      fields.push('failure_reason = @failureReason');
      params.failureReason = extra.failureReason;
    }
    if (extra?.retryCount !== undefined) {
      fields.push('retry_count = @retryCount');
      params.retryCount = extra.retryCount;
    }

    this.db.prepare(`UPDATE transfers SET ${fields.join(', ')} WHERE id = @id`).run(params);

    const updated = this.findById(id);
    if (!updated) throw new Error(`Transfer ${id} not found after update`);
    return updated;
  }

  incrementRetry(id: string): Transfer {
    const current = this.findById(id);
    if (!current) throw new Error(`Transfer ${id} not found`);
    return this.updateStatus(id, current.status, { retryCount: current.retryCount + 1 });
  }

  list(query: TransferListQuery = {}): TransferListResult {
    const conditions: string[] = [];
    const params: Record<string, unknown> = {};

    if (query.status && query.status !== 'ALL') {
      conditions.push('status = @status');
      params.status = query.status;
    }
    if (query.sourceLedger) {
      conditions.push('source_ledger = @sourceLedger');
      params.sourceLedger = query.sourceLedger;
    }
    if (query.targetLedger) {
      conditions.push('target_ledger = @targetLedger');
      params.targetLedger = query.targetLedger;
    }
    if (query.requester) {
      conditions.push('requester = @requester');
      params.requester = query.requester;
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;

    const total = (
      this.db.prepare(`SELECT COUNT(*) as count FROM transfers ${where}`).get(params) as {
        count: number;
      }
    ).count;

    const rows = this.db
      .prepare(`SELECT * FROM transfers ${where} ORDER BY created_at DESC LIMIT @limit OFFSET @offset`)
      .all({ ...params, limit, offset }) as TransferRow[];

    return {
      items: rows.map(rowToTransfer),
      total,
      limit,
      offset,
    };
  }

  findPending(): Transfer[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM transfers
         WHERE status NOT IN ('COMPLETED', 'FAILED', 'ROLLED_BACK')
         ORDER BY created_at ASC`,
      )
      .all() as TransferRow[];
    return rows.map(rowToTransfer);
  }

  findByStatus(status: TransferStatus): Transfer[] {
    const rows = this.db
      .prepare('SELECT * FROM transfers WHERE status = ? ORDER BY created_at ASC')
      .all(status) as TransferRow[];
    return rows.map(rowToTransfer);
  }

  delete(id: string): boolean {
    const result = this.db.prepare('DELETE FROM transfers WHERE id = ?').run(id);
    return result.changes > 0;
  }
}
