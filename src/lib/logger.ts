import pino from 'pino';
import { config, isProduction } from '../config/index.js';

export const logger = pino({
  level: config.LOG_LEVEL,
  ...(isProduction
    ? {}
    : {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'SYS:standard' },
        },
      }),
});

export type Logger = typeof logger;
