import twilio from 'twilio';
import type { AppConfig } from '../config/index.js';
import type { Logger } from '../lib/logger.js';

export interface SendSmsResult {
  sid: string;
  status: 'SENT' | 'FAILED';
}

export class SmsService {
  private client: ReturnType<typeof twilio> | null = null;

  constructor(
    private readonly appConfig: AppConfig,
    private readonly log: Logger,
  ) {
    if (!appConfig.TWILIO_MOCK && appConfig.TWILIO_ACCOUNT_SID && appConfig.TWILIO_AUTH_TOKEN) {
      this.client = twilio(appConfig.TWILIO_ACCOUNT_SID, appConfig.TWILIO_AUTH_TOKEN);
    }
  }

  buildMessageBody(summary: string): string {
    const prefix = 'Call summary: ';
    const maxBody = 160;
    const available = maxBody - prefix.length;
    const truncated = summary.length > available ? `${summary.slice(0, available - 1)}…` : summary;
    return `${prefix}${truncated}`;
  }

  async send(to: string, body: string): Promise<SendSmsResult> {
    if (this.appConfig.TWILIO_MOCK) {
      const sid = `SM_mock_${Date.now()}`;
      this.log.info({ to, body, sid }, '[TWILIO_MOCK] SMS would be sent');
      return { sid, status: 'SENT' };
    }

    if (!this.client || !this.appConfig.TWILIO_FROM_NUMBER) {
      this.log.error('Twilio credentials or FROM number missing');
      return { sid: '', status: 'FAILED' };
    }

    try {
      const message = await this.client.messages.create({
        to,
        from: this.appConfig.TWILIO_FROM_NUMBER,
        body,
      });
      this.log.info({ sid: message.sid, to }, 'SMS sent via Twilio');
      return { sid: message.sid, status: 'SENT' };
    } catch (err) {
      this.log.error({ err, to }, 'Twilio SMS send failed');
      return { sid: '', status: 'FAILED' };
    }
  }
}
