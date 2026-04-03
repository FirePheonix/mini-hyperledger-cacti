import { Request, Response, NextFunction } from 'express';
import { BridgeError } from '@cacti-bridge/types';
import { createLogger } from '@cacti-bridge/logger';

const logger = createLogger('api-gateway:error-handler');

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof BridgeError) {
    logger.warn({ code: err.code, message: err.message }, 'Bridge error');
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body contains invalid JSON',
      },
    });
    return;
  }

  logger.error({ err }, 'Unhandled error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    },
  });
}
