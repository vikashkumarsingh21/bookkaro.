import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { logStructured, redactPii } from './logger.js';

@Catch()
export class PiiSafeExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<{
      method?: string;
      originalUrl?: string;
      url?: string;
      correlationId?: string;
    }>();
    const res = ctx.getResponse<{
      status(code: number): { json(body: unknown): void };
    }>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const rawBody =
      exception instanceof HttpException
        ? exception.getResponse()
        : { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.' };

    const safeBody =
      typeof rawBody === 'string'
        ? { message: redactPii(rawBody), correlationId: req?.correlationId }
        : {
            ...(redactPii(rawBody) as Record<string, unknown>),
            correlationId: req?.correlationId,
          };

    if (status >= 500) {
      logStructured('error', 'http.unhandled_exception', {
        'x-correlation-id': req?.correlationId ?? 'unknown',
        method: req?.method ?? 'UNKNOWN',
        path: req?.originalUrl ?? req?.url ?? 'unknown',
        statusCode: status,
        errorName: exception instanceof Error ? exception.name : 'UnknownError',
        errorMessage: exception instanceof Error ? redactPii(exception.message) : 'Unknown error',
      });
    }

    res.status(status).json(safeBody);
  }
}
