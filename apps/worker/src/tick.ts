import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expireOverdueAmendments, expireOverdueRequests } from './expiry-job.js';
import { deliverBookingInbox } from './inbox.js';
import { claimAndProcessOutboxBatch } from './outbox-processor.js';
import { scheduleProviderReminders } from './reminder-job.js';
import { processBillingCatchUpBatch } from './billing-consumer.js';
import {
  enforceOverdueInvoicesAndGracePeriods,
  purgeExpiredTempUploadsAndRetention,
  runScheduledMonthlySubscriptionBilling,
} from './retention-billing-job.js';

export async function runTick(pool: pg.Pool) {
  const lock = await pool.connect();
  try {
    await lock.query('BEGIN');
    // Release the scheduler lock even if a function is suspended mid-tick.
    await lock.query("SET LOCAL idle_in_transaction_session_timeout = '75s'");
    const gate = await lock.query('SELECT pg_try_advisory_xact_lock(68612213,1) AS acquired');
    if (!gate.rows[0].acquired) return { skipped: true };
    const workerId = 'worker-' + randomUUID();
    await pool.query(`WITH expired AS (
        UPDATE bookkaro.export_jobs SET status='EXPIRED' WHERE id IN (
          SELECT id FROM bookkaro.export_jobs WHERE status='READY' AND expires_at <= now()
          ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED) RETURNING id
      ) DELETE FROM bookkaro.export_snapshots s USING expired e WHERE s.job_id=e.id`);
    const expired = await expireOverdueRequests(pool, 50);
    const expiredAmendments = await expireOverdueAmendments(pool, 50);
    const reminders = await scheduleProviderReminders(pool, 10);
    const billingCatchUp = await processBillingCatchUpBatch(pool, 25);
    const retention = await purgeExpiredTempUploadsAndRetention(pool);
    const subscriptionBilling = await runScheduledMonthlySubscriptionBilling(pool);
    const overdueBilling = await enforceOverdueInvoicesAndGracePeriods(pool);
    const outbox = await claimAndProcessOutboxBatch(
      pool,
      workerId,
      'BOOKING_INBOX',
      deliverBookingInbox,
      25,
    );
    if (
      expired > 0 ||
      expiredAmendments > 0 ||
      reminders.scheduled > 0 ||
      billingCatchUp.scanned > 0 ||
      retention.purgedTempDocs > 0 ||
      subscriptionBilling.draftedInvoices > 0 ||
      overdueBilling.gracePeriodProviders > 0 ||
      overdueBilling.pausedOverdueProviders > 0 ||
      outbox.claimed > 0
    ) {
      console.log(
        JSON.stringify({
          workerId,
          expired,
          expiredAmendments,
          reminders,
          billingCatchUp,
          retention,
          subscriptionBilling,
          overdueBilling,
          outbox,
        }),
      );
    }

    return {
      skipped: false,
      expired,
      expiredAmendments,
      reminders,
      billingCatchUp,
      retention,
      subscriptionBilling,
      overdueBilling,
      outbox,
    };
  } finally {
    try {
      await lock.query('ROLLBACK');
      lock.release();
    } catch {
      lock.release(true);
    }
  }
}

let scheduledPool: pg.Pool | undefined;
export async function scheduledTick() {
  if (!process.env.DATABASE_URL) throw Error('Database is not configured');
  scheduledPool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 4,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
    idleTimeoutMillis: 10000,
  });
  return runTick(scheduledPool);
}
