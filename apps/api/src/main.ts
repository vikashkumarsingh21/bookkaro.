import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { loadApiConfig } from './config.js';

interface MiddlewareRequest {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  correlationId?: string;
}

interface MiddlewareResponse {
  setHeader(name: string, value: string): void;
  status(code: number): { json(body: unknown): void };
}

type NextFn = () => void;

async function bootstrap(): Promise<void> {
  const config = loadApiConfig();
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('v1');
  app.enableCors({
    origin: config.corsOrigin,
    credentials: true,
  });

  // Correlation ID + Origin/CSRF protection for cookie-authorized mutations
  app.use((req: MiddlewareRequest, res: MiddlewareResponse, next: NextFn) => {
    const incomingId = req.headers['x-correlation-id'];
    const correlationId =
      typeof incomingId === 'string' && incomingId.trim() ? incomingId.trim() : randomUUID();
    req.correlationId = correlationId;
    res.setHeader('x-correlation-id', correlationId);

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

  await app.listen(config.port);
  console.log(`@bookkaro/api listening on http://localhost:${config.port}/v1/health`);
}

bootstrap().catch((error: unknown) => {
  console.error('Failed to start @bookkaro/api:', error);
  process.exit(1);
});
