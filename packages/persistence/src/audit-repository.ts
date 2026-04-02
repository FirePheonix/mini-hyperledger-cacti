import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import { AuditEvent } from '@cacti-bridge/types';

interface AuditRow {
  id: string;
  transfer_id: string;
  type: string;
  actor: string;
  timestamp: string;
  metadata: string;
}

function rowToAuditEvent(row: AuditRow): AuditEvent {
  return {
    id: row.id,
    transferId: row.transfer_id,
    type: row.type,
    actor: row.actor,
    timestamp: row.timestamp,
    metadata: JSON.parse(row.metadata) as Record<string, unknown>,
  };
}

export interface CreateAuditEventParams {
  transferId: string;
  type: string;
  actor: string;
  metadata?: Record<string, unknown>;
}

export class AuditRepository {
  constructor(private readonly db: Database.Database) {}

  create(params: CreateAuditEventParams): AuditEvent {
    const event: AuditEvent = {
      id: uuidv4(),
      transferId: params.transferId,
      type: params.type,
      actor: params.actor,
      timestamp: new Date().toISOString(),
      metadata: params.metadata ?? {},
    };

    this.db
      .prepare(
        `INSERT INTO audit_events (id, transfer_id, type, actor, timestamp, metadata)
         VALUES (@id, @transferId, @type, @actor, @timestamp, @metadata)`,
      )
      .run({
        id: event.id,
        transferId: event.transferId,
        type: event.type,
        actor: event.actor,
        timestamp: event.timestamp,
        metadata: JSON.stringify(event.metadata),
      });

    return event;
  }

  findByTransferId(transferId: string): AuditEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM audit_events WHERE transfer_id = ? ORDER BY timestamp ASC')
      .all(transferId) as AuditRow[];
    return rows.map(rowToAuditEvent);
  }

  findByType(type: string, limit = 100): AuditEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM audit_events WHERE type = ? ORDER BY timestamp DESC LIMIT ?')
      .all(type, limit) as AuditRow[];
    return rows.map(rowToAuditEvent);
  }

  findAll(limit = 100, offset = 0): AuditEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM audit_events ORDER BY timestamp DESC LIMIT ? OFFSET ?')
      .all(limit, offset) as AuditRow[];
    return rows.map(rowToAuditEvent);
  }
}
