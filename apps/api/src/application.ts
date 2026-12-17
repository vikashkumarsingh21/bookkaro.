import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import helmet from 'helmet';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { loadApiConfig } from './config.js';
import { logStructured } from './observability/logger.js';
import { PiiSafeExceptionFilter } from './observability/pii-exception.filter.js';

interface MiddlewareRequest {
  method: string;
  originalUrl?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  correlationId?: string;
}

interface MiddlewareResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  status(code: number): { json(body: unknown): void };
  on(event: 'finish', listener: () => void): void;
}

type NextFn = () => void;

export async function createApplication() {
  const config = loadApiConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    abortOnError: false,
    logger: config.nodeEnv === 'production' ? ['error', 'warn'] : undefined,
  });

  app.enableShutdownHooks();
  app.setGlobalPrefix('v1');
  app.useGlobalFilters(new PiiSafeExceptionFilter());

  app.use(
    helmet({
      hsts: { maxAge: 31536000, includeSubDomains: true },
      frameguard: { action: 'deny' },
      noSniff: true,
    }),
  );

  app.useBodyParser('json', { limit: '1mb' });
  app.useBodyParser('urlencoded', { limit: '1mb', extended: true });

  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
  });

  // Correlation ID, structured JSON request logging, and Origin/CSRF check for cookie mutations
  app.use((req: MiddlewareRequest, res: MiddlewareResponse, next: NextFn) => {
    const startNs = process.hrtime.bigint();
    const incomingId = req.headers['x-correlation-id'];
    const correlationId =
      typeof incomingId === 'string' && incomingId.trim() ? incomingId.trim() : randomUUID();
    req.correlationId = correlationId;
    res.setHeader('x-correlation-id', correlationId);

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      logStructured('info', 'http.request', {
        'x-correlation-id': correlationId,
        method: req.method,
        path: req.originalUrl ?? req.url ?? '/',
        statusCode: res.statusCode,
        durationMs: Number(durationMs.toFixed(2)),
      });
    });

    const isMutation = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method.toUpperCase());
    if (isMutation && req.headers.cookie && !req.headers.authorization) {
      const origin = req.headers.origin;
      if (typeof origin !== 'string' || !config.csrfTrustedOrigins.includes(origin)) {
        res.status(403).json({
          code: 'FORBIDDEN',
          message: 'Untrusted origin for cookie-authenticated mutation.',
          correlationId,
        });
        return;
      }
    }

    next();
  });

  return app;
}
