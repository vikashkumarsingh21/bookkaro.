import { setTimeout as delay } from 'node:timers/promises';
import { runTick } from './tick.js';
import pg from 'pg';
import { getWorkerStatus, loadWorkerConfig } from './config.js';

const { Pool } = pg;
async function main(): Promise<void> {
  const config = loadWorkerConfig();
  const status = getWorkerStatus(config);
  console.log(JSON.stringify(status));

  const dbUrl = process.env.DATABASE_URL;
  if (!config.databaseConfigured || !dbUrl) {
    if (process.env.NODE_ENV === 'production') throw new Error('Worker requires DATABASE_URL.');
    console.log('Worker idle: DATABASE_URL not configured.');
    return;
  }

  const pool = new Pool({ connectionString: dbUrl, max: 4 });
  const stop = new AbortController();
  process.once('SIGTERM', () => stop.abort());
  process.once('SIGINT', () => stop.abort());
  try {
    while (!stop.signal.aborted) {
      await runTick(pool).catch((error) => console.error('Worker tick error:', error));
      await delay(config.pollIntervalMs, undefined, { signal: stop.signal }).catch(() => {});
    }
  } finally {
    await pool.end();
  }
}

void main();
