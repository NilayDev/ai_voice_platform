import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional(),
  NOTIFICATION_TO_NUMBER: z.string().min(1),
  TWILIO_MOCK: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  SKIP_TWILIO_SIGNATURE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  WEBHOOK_BASE_URL: z.string().url().default('http://localhost:3000'),
  AWS_REGION: z.string().default('us-east-1'),
  AWS_SQS_QUEUE_URL: z.string().optional(),
  AWS_ENDPOINT_URL: z.string().url().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
});

export type AppConfig = z.infer<typeof envSchema>;

function parseConfig(): AppConfig {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const formatted = result.error.flatten().fieldErrors;
    console.error('Invalid environment configuration:', formatted);
    process.exit(1);
  }
  return result.data;
}

export const config = parseConfig();

export const isProduction = config.NODE_ENV === 'production';
export const isTest = config.NODE_ENV === 'test';
