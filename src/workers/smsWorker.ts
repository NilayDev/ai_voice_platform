import { logger, queueService, callService, prisma } from '../container.js';

async function main(): Promise<void> {
  const abortController = new AbortController();

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'Worker shutting down');
    abortController.abort();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  const handler = async (message: Parameters<typeof callService.processSmsJob>[0]): Promise<void> => {
    await callService.processSmsJob(message);
  };

  if (queueService.usesSqs()) {
    logger.info('SMS worker started — polling SQS');
    await queueService.pollSqs(handler, abortController.signal);
  } else {
    logger.info('SMS worker started — processing in-memory queue');
    queueService.registerInMemoryProcessor(handler);
    await new Promise<void>((resolve) => {
      abortController.signal.addEventListener('abort', () => resolve());
    });
  }

  await prisma.$disconnect();
  logger.info('Worker exited');
}

main().catch((err) => {
  logger.error({ err }, 'Worker fatal error');
  process.exit(1);
});
