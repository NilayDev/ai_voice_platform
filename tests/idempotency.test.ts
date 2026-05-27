import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/lib/prisma.js';
import { getTestApp, validInboundPayload, drainSmsQueue } from './helpers.js';

describe('Webhook idempotency', () => {
  it('returns 200 on duplicate eventId without duplicate DB rows or SMS', async () => {
    const app = await getTestApp();
    const payload = validInboundPayload({ eventId: 'evt_idempotent_test_001' });

    const first = await request(app).post('/webhooks/inbound-call').send(payload);
    expect(first.status).toBe(201);
    const firstId = first.body.id;

    await drainSmsQueue();

    const afterFirst = await prisma.callRecord.findUnique({
      where: { eventId: 'evt_idempotent_test_001' },
    });
    expect(afterFirst?.smsNotificationSid).toMatch(/^SM_mock_/);

    const second = await request(app).post('/webhooks/inbound-call').send(payload);
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(firstId);

    await drainSmsQueue();

    const count = await prisma.callRecord.count({
      where: { eventId: 'evt_idempotent_test_001' },
    });
    expect(count).toBe(1);

    const record = await prisma.callRecord.findUnique({
      where: { eventId: 'evt_idempotent_test_001' },
    });
    expect(record?.smsNotificationSid).toBe(afterFirst?.smsNotificationSid);
  });

  it('uses Idempotency-Key header when provided', async () => {
    const app = await getTestApp();
    const payload = validInboundPayload({ eventId: 'evt_body_ignored' });

    const first = await request(app)
      .post('/webhooks/inbound-call')
      .set('Idempotency-Key', 'evt_header_key_001')
      .send(payload);

    expect(first.status).toBe(201);

    const secondPayload = validInboundPayload({
      eventId: 'evt_different_body',
      callSid: payload.callSid,
    });

    const second = await request(app)
      .post('/webhooks/inbound-call')
      .set('Idempotency-Key', 'evt_header_key_001')
      .send(secondPayload);

    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
  });
});
