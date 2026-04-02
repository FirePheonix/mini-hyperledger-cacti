import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { getConfig } from '@cacti-bridge/config';
import { createLogger } from '@cacti-bridge/logger';

const logger = createLogger('persistence:database');

let _db: Database.Database | null = null;

export function getDatabase(): Database.Database {
  if (_db) return _db;

  const config = getConfig();
  const dbPath = path.resolve(config.DB_PATH);
  const dir = path.dirname(dbPath);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  logger.info({ dbPath }, 'Opening SQLite database');

  _db = new Database(dbPath);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  _db.pragma('synchronous = NORMAL');

  runMigrations(_db);

  return _db;
}

export function getInMemoryDatabase(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  return db;
}

export function closeDatabase(): void {
  if (_db) {
    _db.close();
    _db = null;
    logger.info('Database connection closed');
  }
}

function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS transfers (
      id TEXT PRIMARY KEY,
      correlation_id TEXT NOT NULL,
      source_ledger TEXT NOT NULL,
      target_ledger TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      amount TEXT NOT NULL,
      requester TEXT NOT NULL,
      status TEXT NOT NULL,
      proof_id TEXT,
      policy_decision TEXT,
      failure_reason TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_transfers_status ON transfers(status);
    CREATE INDEX IF NOT EXISTS idx_transfers_source_ledger ON transfers(source_ledger);
    CREATE INDEX IF NOT EXISTS idx_transfers_target_ledger ON transfers(target_ledger);
    CREATE INDEX IF NOT EXISTS idx_transfers_requester ON transfers(requester);
    CREATE INDEX IF NOT EXISTS idx_transfers_correlation_id ON transfers(correlation_id);

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      transfer_id TEXT NOT NULL,
      type TEXT NOT NULL,
      actor TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      metadata TEXT NOT NULL DEFAULT '{}',
      FOREIGN KEY (transfer_id) REFERENCES transfers(id)
    );

    CREATE INDEX IF NOT EXISTS idx_audit_transfer_id ON audit_events(transfer_id);
    CREATE INDEX IF NOT EXISTS idx_audit_type ON audit_events(type);
    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_events(timestamp);
  `);

  logger.debug('Database migrations applied');
}
