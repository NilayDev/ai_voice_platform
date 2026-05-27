import { SQSClient, SendMessageCommand, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';
import type { AppConfig } from '../config/index.js';
import type { Logger } from '../lib/logger.js';

export interface SmsQueueMessage {
  callRecordId: string;
  to: string;
  body: string;
}

type QueueHandler = (message: SmsQueueMessage) => Promise<void>;

export class QueueService {
  private sqsClient: SQSClient | null = null;
  private inMemoryQueue: SmsQueueMessage[] = [];
  private inMemoryProcessing = false;

  constructor(
    private readonly appConfig: AppConfig,
    private readonly log: Logger,
  ) {
    if (appConfig.AWS_SQS_QUEUE_URL) {
      this.sqsClient = new SQSClient({
        region: appConfig.AWS_REGION,
        ...(appConfig.AWS_ENDPOINT_URL
          ? {
              endpoint: appConfig.AWS_ENDPOINT_URL,
              credentials: {
                accessKeyId: appConfig.AWS_ACCESS_KEY_ID ?? 'test',
                secretAccessKey: appConfig.AWS_SECRET_ACCESS_KEY ?? 'test',
              },
            }
          : {}),
      });
    } else {
      this.log.warn('AWS_SQS_QUEUE_URL not set — using in-process queue (dev only)');
    }
  }

  usesSqs(): boolean {
    return this.sqsClient !== null && !!this.appConfig.AWS_SQS_QUEUE_URL;
  }

  async enqueue(message: SmsQueueMessage): Promise<void> {
    if (this.sqsClient && this.appConfig.AWS_SQS_QUEUE_URL) {
      await this.sqsClient.send(
        new SendMessageCommand({
          QueueUrl: this.appConfig.AWS_SQS_QUEUE_URL,
          MessageBody: JSON.stringify(message),
        }),
      );
      this.log.info({ callRecordId: message.callRecordId }, 'SMS job enqueued to SQS');
      return;
    }

    this.inMemoryQueue.push(message);
    this.log.info({ callRecordId: message.callRecordId }, 'SMS job enqueued to in-memory queue');
  }

  /** Process in-memory queue immediately (used in tests and when no worker runs). */
  async drainInMemory(handler: QueueHandler): Promise<void> {
    while (this.inMemoryQueue.length > 0) {
      const msg = this.inMemoryQueue.shift();
      if (msg) {
        await handler(msg);
      }
    }
  }

  registerInMemoryProcessor(handler: QueueHandler): void {
    if (this.inMemoryProcessing) return;
    this.inMemoryProcessing = true;

    const process = async (): Promise<void> => {
      while (this.inMemoryQueue.length > 0) {
        const msg = this.inMemoryQueue.shift();
        if (msg) {
          try {
            await handler(msg);
          } catch (err) {
            this.log.error({ err, msg }, 'In-memory queue handler failed');
          }
        }
      }
      setImmediate(process);
    };

    setImmediate(process);
  }

  async pollSqs(handler: QueueHandler, signal: AbortSignal): Promise<void> {
    if (!this.sqsClient || !this.appConfig.AWS_SQS_QUEUE_URL) {
      throw new Error('SQS not configured');
    }

    while (!signal.aborted) {
      try {
        const response = await this.sqsClient.send(
          new ReceiveMessageCommand({
            QueueUrl: this.appConfig.AWS_SQS_QUEUE_URL,
            MaxNumberOfMessages: 10,
            WaitTimeSeconds: 20,
            VisibilityTimeout: 30,
          }),
        );

        for (const sqsMessage of response.Messages ?? []) {
          if (!sqsMessage.Body || !sqsMessage.ReceiptHandle) continue;

          const parsed = JSON.parse(sqsMessage.Body) as SmsQueueMessage;
          await handler(parsed);

          await this.sqsClient.send(
            new DeleteMessageCommand({
              QueueUrl: this.appConfig.AWS_SQS_QUEUE_URL,
              ReceiptHandle: sqsMessage.ReceiptHandle,
            }),
          );
        }
      } catch (err) {
        if (signal.aborted) break;
        this.log.error({ err }, 'SQS poll error');
        await sleep(5000);
      }
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
