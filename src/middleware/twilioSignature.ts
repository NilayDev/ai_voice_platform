import type { Request, Response, NextFunction } from 'express';
import twilio from 'twilio';
import { config } from '../config/index.js';
import { logger } from '../lib/logger.js';
import { AppError } from './errorHandler.js';

export function twilioSignatureMiddleware(req: Request, _res: Response, next: NextFunction): void {
  // Read from process.env only so tests (and runtime overrides) can toggle without reloading config.
  const skipSignature =
    process.env.SKIP_TWILIO_SIGNATURE === 'true' || process.env.SKIP_TWILIO_SIGNATURE === '1';

  if (skipSignature) {
    logger.warn(
      'SKIP_TWILIO_SIGNATURE=true — Twilio webhook signature validation is DISABLED. Do not use in production.',
    );
    next();
    return;
  }

  const authToken = process.env.TWILIO_AUTH_TOKEN ?? config.TWILIO_AUTH_TOKEN;

  if (!authToken) {
    logger.warn('TWILIO_AUTH_TOKEN not set — skipping signature validation');
    next();
    return;
  }

  const signature = req.headers['x-twilio-signature'];
  if (typeof signature !== 'string') {
    next(new AppError(403, 'Missing X-Twilio-Signature header'));
    return;
  }

  const webhookUrl = `${config.WEBHOOK_BASE_URL}${req.originalUrl}`;
  const params = req.body as Record<string, string>;

  const valid = twilio.validateRequest(authToken, signature, webhookUrl, params);

  if (!valid) {
    next(new AppError(403, 'Invalid Twilio webhook signature'));
    return;
  }

  next();
}
