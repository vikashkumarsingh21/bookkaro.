import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { getWorkerStatus, loadWorkerConfig } from './config.js';

const { Pool } = pg;
import { expireOverdueAmendments, expireOverdueRequests } from './expiry-job.js';
import { claimAndProcessOutboxBatch } from './outbox-processor.js';
import { scheduleProviderReminders } from './reminder-job.js';
import { processBillingCatchUpBatch } from './billing-consumer.js';

async function main(): Promise<void> {
  const config = loadWorkerConfig();
  const status = getWorkerStatus(config);
  console.log(JSON.stringify(status));

  const dbUrl = process.env.DATABASE_URL;
  if (!config.databaseConfigured || !dbUrl) {
    console.log('Worker idle: DATABASE_URL not configured.');
    return;
  }

  const pool = new Pool({ connectionString: dbUrl, max: 4 });
  const workerId = `worker-${randomUUID().slice(0, 8)}`;

  const runTick = async () => {
    try {
      const expired = await expireOverdueRequests(pool, 50);
      const expiredAmendments = await expireOverdueAmendments(pool, 50);
      const reminders = await scheduleProviderReminders(pool, 10);
      const billingCatchUp = await processBillingCatchUpBatch(pool, 25);
      const outbox = await claimAndProcessOutboxBatch(
        pool,
        workerId,
        'INTERNAL_LOG_CONSUMER',
        async (ev) => {
          console.log(`[outbox] processed ${ev.event_type} aggregate=${ev.aggregate_id}`);
        },
        25,
      );
      if (
        expired > 0 ||
        expiredAmendments > 0 ||
        reminders.scheduled > 0 ||
        billingCatchUp.scanned > 0 ||
        outbox.claimed > 0
      ) {
        console.log(
          JSON.stringify({ workerId, expired, expiredAmendments, reminders, billingCatchUp, outbox }),
        );
      }
    } catch (err) {
      console.error('Worker tick error:', err);
    }
  };

  await runTick();
  setInterval(() => {
    void runTick();
  }, config.pollIntervalMs);
}

void main();
