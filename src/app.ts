import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { logger } from './lib/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.routes.js';
import { callsRouter } from './routes/calls.routes.js';
import { webhookRouter } from './routes/webhook.routes.js';

const openApiFilePath = path.resolve(process.cwd(), 'docs/openapi.yaml');
const openApiDocument = YAML.parse(readFileSync(openApiFilePath, 'utf8')) as Record<string, unknown>;

export function createApp(): express.Application {
  const app = express();

  app.use(helmet());
  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) =>
        (req.headers['x-request-id'] as string | undefined) ??
        `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      customProps: (req) => ({
        eventId: req.headers['idempotency-key'] ?? (req.body as { eventId?: string })?.eventId,
      }),
    }),
  );

  app.use(healthRouter);
  app.get('/openapi.yaml', (_req, res) => {
    res.sendFile(openApiFilePath);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  app.use(webhookRouter);
  app.use(callsRouter);

  app.use(errorHandler);

  return app;
}
