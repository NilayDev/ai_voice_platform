import { execSync } from 'node:child_process';
import { beforeAll, afterAll, beforeEach } from 'vitest';

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgresql://voice:voice@localhost:5433/voice_platform_test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.NOTIFICATION_TO_NUMBER = process.env.NOTIFICATION_TO_NUMBER ?? '+15550009999';
process.env.TWILIO_MOCK = 'true';
process.env.SKIP_TWILIO_SIGNATURE = 'true';
process.env.LOG_LEVEL = 'silent';
process.env.AWS_SQS_QUEUE_URL = '';

let prisma: typeof import('../src/lib/prisma.js').prisma;

beforeAll(async () => {
  try {
    execSync('npx prisma migrate deploy', {
      env: { ...process.env, DATABASE_URL: testDatabaseUrl },
      stdio: 'pipe',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Test database migration failed. Start Postgres with: docker compose up -d postgres-test\n${message}`,
    );
  }

  const prismaModule = await import('../src/lib/prisma.js');
  prisma = prismaModule.prisma;
});

beforeEach(async () => {
  if (!prisma) {
    const prismaModule = await import('../src/lib/prisma.js');
    prisma = prismaModule.prisma;
  }
  await prisma.callRecord.deleteMany();
});

afterAll(async () => {
  if (prisma) {
    await prisma.$disconnect();
  }
});
