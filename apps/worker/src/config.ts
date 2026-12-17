import { z } from 'zod';
import type { ServiceStatusReport } from '@bookkaro/contracts';

export interface WorkerConfig {
  nodeEnv: string;
  appEnv: string;
  pollIntervalMs: number;
  databaseUrl: string | null;
  databaseConfigured: boolean;
}

const workerEnvSchema = z.object({
  NODE_ENV: z.string().optional(),
  APP_ENV: z.string().optional(),
  WORKER_POLL_INTERVAL_MS: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  ENABLE_DEMO_PREVIEW: z.string().optional(),
  ALLOW_MOCK_AUTH: z.string().optional(),
  ALLOW_LOCAL_SANDBOX: z.string().optional(),
  ALLOW_STAGING_OVERRIDES: z.string().optional(),
});

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = workerEnvSchema.parse(env);
  const nodeEnv = parsed.NODE_ENV ?? 'development';
  const appEnv = parsed.APP_ENV ?? (nodeEnv === 'production' ? 'production' : 'local');
  const isProd = nodeEnv === 'production';

  const rawPoll = parsed.WORKER_POLL_INTERVAL_MS ?? '5000';
  const pollIntervalMs = Number.parseInt(rawPoll, 10);
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 500) {
    throw new Error(
      `Invalid WORKER_POLL_INTERVAL_MS: "${rawPoll}". Expected an integer >= 500 ms.`,
    );
  }

  const databaseUrl =
    parsed.DATABASE_URL && !parsed.DATABASE_URL.includes('postgres:postgres@localhost')
      ? parsed.DATABASE_URL.trim()
      : null;

  if (isProd) {
    const stagingOverride = parsed.ALLOW_STAGING_OVERRIDES === 'true';
    const hasBypassFlag =
      parsed.ENABLE_DEMO_PREVIEW === 'true' ||
      parsed.ALLOW_MOCK_AUTH === 'true' ||
      parsed.ALLOW_LOCAL_SANDBOX === 'true' ||
      appEnv === 'demo' ||
      appEnv === 'local-sandbox' ||
      appEnv === 'mock';
    if (hasBypassFlag && !stagingOverride) {
      throw new Error(
        'Production worker boot blocked: demo, local-sandbox, or mock bypass flags are forbidden.',
      );
    }
    if (!databaseUrl) {
      throw new Error('Production worker boot failed: DATABASE_URL is required.');
    }
  }

  return {
    nodeEnv,
    appEnv,
    pollIntervalMs,
    databaseUrl,
    databaseConfigured: Boolean(databaseUrl),
  };
}

export function getWorkerStatus(config: WorkerConfig): ServiceStatusReport {
  return {
    service: '@bookkaro/worker',
    version: '0.1.0',
    environment: config.appEnv,
    status: 'ok',
    timestampUtc: new Date().toISOString(),
    capabilities: {
      databaseConfigured: config.databaseConfigured,
      authConfigured: false,
      bookingEngineOperational: false,
      outboxWorkerOperational: config.databaseConfigured,
    },
    note: 'Standalone production worker with advisory-locked expiry, outbox, overdue billing, and retention jobs.',
  };
}
