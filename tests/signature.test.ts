import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import twilio from 'twilio';
import { createApp } from '../src/app.js';
import { validInboundPayload } from './helpers.js';

describe('Twilio signature validation', () => {
  const originalSkip = process.env.SKIP_TWILIO_SIGNATURE;
  const originalToken = process.env.TWILIO_AUTH_TOKEN;
  const originalBaseUrl = process.env.WEBHOOK_BASE_URL;

  beforeEach(() => {
    process.env.SKIP_TWILIO_SIGNATURE = 'false';
    process.env.TWILIO_AUTH_TOKEN = 'test_auth_token';
    process.env.WEBHOOK_BASE_URL = 'http://localhost:3000';
    process.env.TWILIO_MOCK = 'true';
    process.env.AWS_SQS_QUEUE_URL = '';
  });

  afterEach(() => {
    process.env.SKIP_TWILIO_SIGNATURE = originalSkip;
    process.env.TWILIO_AUTH_TOKEN = originalToken;
    process.env.WEBHOOK_BASE_URL = originalBaseUrl;
    vi.restoreAllMocks();
  });

  it('rejects invalid signature when validation enabled', async () => {
    vi.spyOn(twilio, 'validateRequest').mockReturnValue(false);

    const app = createApp();
    const payload = validInboundPayload({ eventId: 'evt_sig_fail' });

    const res = await request(app)
      .post('/webhooks/inbound-call')
      .set('X-Twilio-Signature', 'invalid')
      .send(payload);

    expect(res.status).toBe(403);
  });
});
