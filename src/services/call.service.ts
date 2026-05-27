import { SmsStatus, type CallRecord, type Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import type { Logger } from '../lib/logger.js';
import type { AppConfig } from '../config/index.js';
import { IdempotencyService } from './idempotency.service.js';
import { SummaryService } from './summary.service.js';
import { QueueService, type SmsQueueMessage } from './queue.service.js';
import { SmsService } from './sms.service.js';

export interface InboundCallPayload {
  eventId: string;
  callSid: string;
  from: string;
  to: string;
  direction: string;
  status: string;
  durationSeconds?: number;
  startedAt?: string;
  endedAt?: string;
  transcript?: string;
}

export interface CallRecordResponse {
  id: string;
  eventId: string;
  callSid: string;
  status: string;
  summary: string | null;
  smsNotificationStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessInboundResult {
  record: CallRecordResponse;
  httpStatus: 200 | 201;
  isReplay: boolean;
}

export class CallService {
  constructor(
    private readonly db: PrismaClient,
    private readonly idempotency: IdempotencyService,
    private readonly summary: SummaryService,
    private readonly queue: QueueService,
    private readonly sms: SmsService,
    private readonly appConfig: AppConfig,
    private readonly log: Logger,
  ) {}

  toResponse(record: CallRecord): CallRecordResponse {
    return {
      id: record.id,
      eventId: record.eventId,
      callSid: record.callSid,
      status: 'processed',
      summary: record.summary,
      smsNotificationStatus: record.smsNotificationStatus.toLowerCase(),
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  resolveEventId(headerKey: string | undefined, bodyEventId: string): string {
    return headerKey?.trim() || bodyEventId;
  }

  async processInboundCall(
    payload: InboundCallPayload,
    eventId: string,
    rawPayload: Prisma.InputJsonValue,
  ): Promise<ProcessInboundResult> {
    const existing = await this.idempotency.findByEventId(eventId);
    if (existing) {
      this.idempotency.logDuplicateReplay(eventId, payload.callSid);
      return {
        record: this.toResponse(existing),
        httpStatus: 200,
        isReplay: true,
      };
    }

    const summaryText = this.summary.generate({
      fromNumber: payload.from,
      toNumber: payload.to,
      direction: payload.direction,
      callStatus: payload.status,
      durationSeconds: payload.durationSeconds,
      transcript: payload.transcript,
    });

    try {
      const record = await this.db.callRecord.create({
        data: {
          eventId,
          callSid: payload.callSid,
          fromNumber: payload.from,
          toNumber: payload.to,
          direction: payload.direction,
          callStatus: payload.status,
          durationSeconds: payload.durationSeconds,
          startedAt: payload.startedAt ? new Date(payload.startedAt) : undefined,
          endedAt: payload.endedAt ? new Date(payload.endedAt) : undefined,
          transcript: payload.transcript,
          summary: summaryText,
          smsNotificationStatus: SmsStatus.PENDING,
          rawPayload,
        },
      });

      await this.enqueueSmsNotification(record.id, summaryText);

      const updated = await this.db.callRecord.findUniqueOrThrow({ where: { id: record.id } });
      this.log.info({ eventId, callSid: payload.callSid, id: record.id }, 'Inbound call processed');

      return {
        record: this.toResponse(updated),
        httpStatus: 201,
        isReplay: false,
      };
    } catch (error) {
      if (this.idempotency.isUniqueViolation(error)) {
        const duplicate = await this.idempotency.findByEventId(eventId);
        if (!duplicate) throw error;

        this.idempotency.logDuplicateReplay(eventId, payload.callSid);
        return {
          record: this.toResponse(duplicate),
          httpStatus: 200,
          isReplay: true,
        };
      }
      throw error;
    }
  }

  private async enqueueSmsNotification(callRecordId: string, summary: string): Promise<void> {
    const body = this.sms.buildMessageBody(summary);
    const message: SmsQueueMessage = {
      callRecordId,
      to: this.appConfig.NOTIFICATION_TO_NUMBER,
      body,
    };

    await this.queue.enqueue(message);

    await this.db.callRecord.update({
      where: { id: callRecordId },
      data: { smsNotificationStatus: SmsStatus.QUEUED },
    });
  }

  async processSmsJob(message: SmsQueueMessage): Promise<void> {
    const record = await this.db.callRecord.findUnique({ where: { id: message.callRecordId } });
    if (!record) {
      this.log.warn({ callRecordId: message.callRecordId }, 'Call record not found for SMS job');
      return;
    }

    if (record.smsNotificationStatus === SmsStatus.SENT || record.smsNotificationStatus === SmsStatus.SKIPPED) {
      this.log.info({ callRecordId: message.callRecordId }, 'SMS already sent or skipped');
      return;
    }

    const result = await this.sms.send(message.to, message.body);

    await this.db.callRecord.update({
      where: { id: message.callRecordId },
      data: {
        smsNotificationStatus: result.status === 'SENT' ? SmsStatus.SENT : SmsStatus.FAILED,
        smsNotificationSid: result.sid || null,
      },
    });
  }

  async listCalls(params: {
    limit: number;
    cursor?: string;
    callSid?: string;
  }): Promise<{ data: CallRecordResponse[]; nextCursor: string | null }> {
    const take = params.limit + 1;
    const cursorDate = params.cursor ? new Date(params.cursor) : undefined;

    const records = await this.db.callRecord.findMany({
      where: {
        ...(params.callSid ? { callSid: params.callSid } : {}),
        ...(cursorDate && !Number.isNaN(cursorDate.getTime())
          ? { createdAt: { lt: cursorDate } }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    const hasMore = records.length > params.limit;
    const page = hasMore ? records.slice(0, params.limit) : records;
    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? last.createdAt.toISOString() : null;

    return {
      data: page.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  async getCallById(id: string): Promise<CallRecordResponse | null> {
    const record = await this.db.callRecord.findUnique({ where: { id } });
    return record ? this.toResponse(record) : null;
  }
}
