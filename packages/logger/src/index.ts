import pino, { Logger, LoggerOptions } from 'pino';
import { getConfig } from '@cacti-bridge/config';

let _rootLogger: Logger | null = null;

function buildOptions(): LoggerOptions {
  const config = getConfig();
  const isDev = config.NODE_ENV !== 'production';

  const base: LoggerOptions = {
    level: config.LOG_LEVEL,
    base: { service: 'cacti-bridge' },
    timestamp: pino.stdTimeFunctions.isoTime,
    serializers: {
      err: pino.stdSerializers.err,
      error: pino.stdSerializers.err,
    },
    formatters: {
      level(label) {
        return { level: label };
      },
    },
  };

  if (isDev) {
    return {
      ...base,
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:HH:MM:ss.l',
          ignore: 'pid,hostname',
          messageFormat: '[{component}] {msg}',
        },
      },
    };
  }

  return base;
}

export function createRootLogger(): Logger {
  _rootLogger = pino(buildOptions());
  return _rootLogger;
}

export function getRootLogger(): Logger {
  if (!_rootLogger) {
    _rootLogger = createRootLogger();
  }
  return _rootLogger;
}

export function createLogger(component: string, bindings?: Record<string, unknown>): Logger {
  return getRootLogger().child({ component, ...bindings });
}

export type { Logger };
