import 'express-async-errors';
import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { getConfig } from '@cacti-bridge/config';
import { TransferOrchestrator, ConnectorRegistry, connectorRegistry as defaultRegistry } from '@cacti-bridge/core';
import { TransferRepository, AuditRepository } from '@cacti-bridge/persistence';
import { requestLogger } from './middleware/request-logger';
import { errorHandler } from './middleware/error-handler';
import { createTransferRoutes } from './routes/transfers';
import { createConnectorRoutes } from './routes/connectors';
import { createHealthRoutes } from './routes/health';
import { createMetricsRoutes } from './routes/metrics';
import { openApiSpec } from './openapi';

export function createApp(deps: {
  orchestrator: TransferOrchestrator;
  transferRepo: TransferRepository;
  auditRepo: AuditRepository;
  registry?: ConnectorRegistry;
}): Express {
  const config = getConfig();
  const registry = deps.registry ?? defaultRegistry;
  const app = express();

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: config.CORS_ORIGINS }));
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  const prefix = config.API_PREFIX;

  app.use(`${prefix}/transfers`, createTransferRoutes(deps.orchestrator, deps.auditRepo));
  app.use(`${prefix}/connectors`, createConnectorRoutes(registry));
  app.use(`${prefix}/health`, createHealthRoutes(registry));
  app.use(`${prefix}/metrics`, createMetricsRoutes(deps.transferRepo));

  app.use(
    `${prefix}/docs`,
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec, {
      customSiteTitle: 'Cacti Bridge API',
      swaggerOptions: { persistAuthorization: true },
    }),
  );

  app.get(`${prefix}/openapi.json`, (_req, res) => {
    res.json(openApiSpec);
  });

  app.use(errorHandler);

  return app;
}
