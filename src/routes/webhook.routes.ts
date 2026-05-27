import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { callService } from '../container.js';
import { validateBody } from '../middleware/validate.js';
import { twilioSignatureMiddleware } from '../middleware/twilioSignature.js';
import { inboundCallSchema, type InboundCallBody } from '../schemas/inboundCall.schema.js';

export const webhookRouter = Router();

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many webhook requests' },
});

webhookRouter.post(
  '/webhooks/inbound-call',
  webhookLimiter,
  twilioSignatureMiddleware,
  validateBody(inboundCallSchema),
  async (req, res, next) => {
    try {
      const body = req.body as InboundCallBody;
      const idempotencyHeader = req.headers['idempotency-key'];
      const headerKey = typeof idempotencyHeader === 'string' ? idempotencyHeader : undefined;
      const eventId = callService.resolveEventId(headerKey, body.eventId);

      const result = await callService.processInboundCall(body, eventId, body);

      res.status(result.httpStatus).json(result.record);
    } catch (err) {
      next(err);
    }
  },
);
