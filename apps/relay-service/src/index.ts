import { loadConfig } from '@cacti-bridge/config';
import { createRootLogger, createLogger } from '@cacti-bridge/logger';

const config = loadConfig();
createRootLogger();
const logger = createLogger('relay-service');

import { bootstrap } from './bootstrap';
import { RelayWorker } from './worker';
import { createStatusServer } from './status-server';

async function main(): Promise<void> {
  const { orchestrator, transferRepo } = await bootstrap();

  const worker = new RelayWorker(orchestrator, transferRepo);
  worker.start();

  const server = createStatusServer(worker, transferRepo);

  logger.info(
    { pollIntervalMs: config.RELAY_POLL_INTERVAL_MS, maxRetries: config.RELAY_MAX_RETRIES },
    'Relay service started',
  );

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down relay service');
    worker.stop();
    server.close(() => {
      logger.info('Status server closed');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Fatal relay startup error:', err);
  process.exit(1);
});
