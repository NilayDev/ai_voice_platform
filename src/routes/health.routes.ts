import { Router } from 'express';
import { checkDatabaseConnection } from '../lib/prisma.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

healthRouter.get('/health/ready', async (_req, res) => {
  const dbOk = await checkDatabaseConnection();
  if (!dbOk) {
    res.status(503).json({ status: 'not_ready', database: 'down' });
    return;
  }
  res.json({ status: 'ready', database: 'up' });
});
