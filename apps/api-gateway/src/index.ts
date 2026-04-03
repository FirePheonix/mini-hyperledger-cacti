import { loadConfig } from '@cacti-bridge/config';
import { createRootLogger, createLogger } from '@cacti-bridge/logger';

const config = loadConfig();
createRootLogger();
const logger = createLogger('api-gateway');

import { bootstrap } from './bootstrap';
import { createApp } from './app';

async function main(): Promise<void> {
  const deps = await bootstrap();
  const app = createApp(deps);

  const server = app.listen(config.API_PORT, config.API_HOST, () => {
    logger.info(
      {
        host: config.API_HOST,
        port: config.API_PORT,
        prefix: config.API_PREFIX,
        docs: `http://${config.API_HOST}:${config.API_PORT}${config.API_PREFIX}/docs`,
      },
      'API Gateway started',
    );
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down');
    server.close(() => {
      logger.info('HTTP server closed');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
