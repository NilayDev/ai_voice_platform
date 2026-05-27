import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { getTestApp, validInboundPayload, drainSmsQueue } from './helpers.js';

describe('GET /calls', () => {
  it('returns a single call by id', async () => {
    const app = await getTestApp();
    const payload = validInboundPayload();

    const created = await request(app).post('/webhooks/inbound-call').send(payload);
    expect(created.status).toBe(201);
    await drainSmsQueue();

    const res = await request(app).get(`/calls/${created.body.id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(created.body.id);
    expect(res.body.eventId).toBe(payload.eventId);
  });

  it('returns 404 for unknown id', async () => {
    const app = await getTestApp();
    const res = await request(app).get('/calls/00000000-0000-4000-8000-000000000099');
    expect(res.status).toBe(404);
  });

  it('lists calls with pagination', async () => {
    const app = await getTestApp();

    for (let i = 0; i < 3; i++) {
      await request(app)
        .post('/webhooks/inbound-call')
        .send(validInboundPayload({ eventId: `evt_list_${i}` }));
    }
    await drainSmsQueue();

    const res = await request(app).get('/calls?limit=2');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.pagination.limit).toBe(2);
  });
});

describe('GET /health', () => {
  it('returns ok for liveness', async () => {
    const app = await getTestApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});
