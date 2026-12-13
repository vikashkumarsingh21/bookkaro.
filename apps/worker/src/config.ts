import type { ServiceStatusReport } from '@bookkaro/contracts';

export interface WorkerConfig {
  appEnv: string;
  pollIntervalMs: number;
  databaseConfigured: boolean;
}

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const rawPoll = env.WORKER_POLL_INTERVAL_MS ?? '5000';
  const pollIntervalMs = Number.parseInt(rawPoll, 10);
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 500) {
    throw new Error(
      `Invalid WORKER_POLL_INTERVAL_MS: "${rawPoll}". Expected an integer >= 500 ms.`,
    );
  }

  return {
    appEnv: env.APP_ENV ?? 'local',
    pollIntervalMs,
    databaseConfigured: Boolean(env.DATABASE_URL && !env.DATABASE_URL.includes('postgres:postgres@localhost')),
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
      outboxWorkerOperational: false,
    },
    note: 'Milestone 1 worker foundation only. PostgreSQL outbox consumers and request expiry jobs are not yet implemented.',
  };
}
