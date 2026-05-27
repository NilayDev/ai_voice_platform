import { z } from 'zod';

export const inboundCallSchema = z.object({
  eventId: z.string().min(1),
  callSid: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  direction: z.enum(['inbound', 'outbound']),
  status: z.string().min(1),
  durationSeconds: z.number().int().nonnegative().optional(),
  startedAt: z.string().datetime().optional(),
  endedAt: z.string().datetime().optional(),
  transcript: z.string().optional(),
});

export type InboundCallBody = z.infer<typeof inboundCallSchema>;
