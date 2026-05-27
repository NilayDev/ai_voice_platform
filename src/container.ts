import { config } from './config/index.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { CallService } from './services/call.service.js';
import { IdempotencyService } from './services/idempotency.service.js';
import { SummaryService } from './services/summary.service.js';
import { QueueService } from './services/queue.service.js';
import { SmsService } from './services/sms.service.js';

const idempotencyService = new IdempotencyService(prisma, logger);
const summaryService = new SummaryService();
const queueService = new QueueService(config, logger);
const smsService = new SmsService(config, logger);

export const callService = new CallService(
  prisma,
  idempotencyService,
  summaryService,
  queueService,
  smsService,
  config,
  logger,
);

export { queueService, smsService, config, logger, prisma };
