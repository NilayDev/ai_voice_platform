import type { Application } from 'express';

let appInstance: Application | null = null;

export async function getTestApp(): Promise<Application> {
  if (!appInstance) {
    const { createApp } = await import('../src/app.js');
    const { callService, queueService } = await import('../src/container.js');

    appInstance = createApp();
    if (!queueService.usesSqs()) {
      queueService.registerInMemoryProcessor((msg) => callService.processSmsJob(msg));
    }
  }
  return appInstance;
}

export async function drainSmsQueue(): Promise<void> {
  const { queueService, callService } = await import('../src/container.js');
  await queueService.drainInMemory(callService.processSmsJob.bind(callService));
  await new Promise((r) => setTimeout(r, 50));
}

export function validInboundPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    eventId: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    callSid: `CA${Math.random().toString(36).slice(2, 34)}`,
    from: '+15551234567',
    to: '+15559876543',
    direction: 'inbound',
    status: 'completed',
    durationSeconds: 42,
    startedAt: '2026-05-27T10:00:00.000Z',
    endedAt: '2026-05-27T10:00:42.000Z',
    transcript: 'Customer asked about billing.',
    ...overrides,
  };
}
