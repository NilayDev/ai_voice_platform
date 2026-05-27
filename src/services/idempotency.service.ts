import { Prisma } from '@prisma/client';
import type { CallRecord } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import type { Logger } from '../lib/logger.js';

export class IdempotencyService {
  constructor(
    private readonly db: PrismaClient,
    private readonly log: Logger,
  ) {}

  isUniqueViolation(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }

  async findByEventId(eventId: string): Promise<CallRecord | null> {
    return this.db.callRecord.findUnique({ where: { eventId } });
  }

  logDuplicateReplay(eventId: string, callSid: string): void {
    this.log.info({ eventId, callSid }, 'Idempotent replay detected — skipping side effects');
  }
}
