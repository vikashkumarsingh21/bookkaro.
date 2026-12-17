import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { getWorkerStatus, loadWorkerConfig } from './config.js';
import { runTick } from './tick.js';

const { Pool } = pg;

function logWorker(level: 'info' | 'error', event: string, meta: Record<string, unknown> = {}) {
  const line = JSON.stringify({
    timestampUtc: new Date().toISOString(),
    level,
    service: '@bookkaro/worker',
    event,
    ...meta,
  });
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

async function main(): Promise<void> {
  const config = loadWorkerConfig();
  const status = getWorkerStatus(config);
  logWorker('info', 'worker.startup', { status });

  if (!config.databaseConfigured || !config.databaseUrl) {
    if (config.nodeEnv === 'production') {
      throw new Error('Worker requires DATABASE_URL in production.');
    }
    logWorker('info', 'worker.idle', { reason: 'DATABASE_URL not configured' });
    return;
  }

  const maxPool = Number(process.env.DATABASE_POOL_MAX ?? '6');
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: Number.isInteger(maxPool) && maxPool >= 1 && maxPool <= 50 ? maxPool : 6,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
  });

  const stop = new AbortController();
  const onSignal = (signal: string) => {
    if (!stop.signal.aborted) {
      logWorker('info', 'worker.shutdown.requested', { signal });
      stop.abort();
    }
  };
  process.once('SIGTERM', () => onSignal('SIGTERM'));
  process.once('SIGINT', () => onSignal('SIGINT'));

  try {
    while (!stop.signal.aborted) {
      await runTick(pool).catch((error) =>
        logWorker('error', 'worker.tick.error', {
          message: error instanceof Error ? error.message : String(error),
        }),
      );
      if (!stop.signal.aborted) {
        await delay(config.pollIntervalMs, undefined, { signal: stop.signal }).catch(() => {});
      }
    }
  } finally {
    await pool.end();
    logWorker('info', 'worker.shutdown.complete');
  }
}

main().catch((error: unknown) => {
  logWorker('error', 'worker.boot.failed', {
    message: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
