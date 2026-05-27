import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/lib/prisma.js';
import { getTestApp, validInboundPayload, drainSmsQueue } from './helpers.js';

describe('POST /webhooks/inbound-call', () => {
  it('creates a call record and returns 201', async () => {
    const app = await getTestApp();
    const payload = validInboundPayload();

    const res = await request(app).post('/webhooks/inbound-call').send(payload);

    expect(res.status).toBe(201);
    expect(res.body.eventId).toBe(payload.eventId);
    expect(res.body.callSid).toBe(payload.callSid);
    expect(res.body.summary).toBeTruthy();
    expect(res.body.smsNotificationStatus).toMatch(/queued|sent|pending/i);

    await drainSmsQueue();

    const dbRecord = await prisma.callRecord.findUnique({ where: { eventId: payload.eventId as string } });
    expect(dbRecord).not.toBeNull();
    expect(dbRecord?.summary).toBeTruthy();
  });

  it('returns 400 for invalid payload', async () => {
    const app = await getTestApp();

    const res = await request(app)
      .post('/webhooks/inbound-call')
      .send({ eventId: 'only-event' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
  });
});
