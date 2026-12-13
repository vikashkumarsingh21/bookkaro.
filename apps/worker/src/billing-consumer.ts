import type { Pool } from 'pg';

export const BILLING_CONSUMER_NAME = 'BILLING_LEDGER_CONSUMER';

export interface BillingOutboxRow {
  id: string;
  aggregate_id: string;
  aggregate_version: number;
  event_type: string;
  created_at: string;
  payload: Record<string, unknown>;
}

/**
 * Bounded, resumable catch-up consumer for retained BookingCompleted outbox events.
 * Uses its own billing_consumer_checkpoints + outbox_consumer_dedup consumerName so
 * notification checkpoints and customer messages are never reset or resent.
 */
export async function processBillingCatchUpBatch(
  pool: Pool,
  batchSize = 25,
): Promise<{ scanned: number; accrued: number; blocked: number; skipped: number }> {
  const client = await pool.connect();
  let accrued = 0;
  let blocked = 0;
  let skipped = 0;

  try {
    const eventsRes = await client.query<BillingOutboxRow>(
      `SELECT oe.id, oe.aggregate_id, oe.aggregate_version, oe.event_type, oe.created_at, oe.payload
       FROM bookkaro.outbox_events oe
       WHERE oe.event_type = 'BookingCompleted'
         AND NOT EXISTS (
           SELECT 1 FROM bookkaro.outbox_consumer_dedup d
           WHERE d.consumer_name = $1 AND d.outbox_event_id = oe.id
         )
       ORDER BY oe.created_at ASC
       LIMIT $2`,
      [BILLING_CONSUMER_NAME, batchSize],
    );

    for (const ev of eventsRes.rows) {
      await client.query('BEGIN');
      try {
        const dedup = await client.query(
          `INSERT INTO bookkaro.outbox_consumer_dedup (consumer_name, outbox_event_id)
           VALUES ($1, $2)
           ON CONFLICT (consumer_name, outbox_event_id) DO NOTHING
           RETURNING outbox_event_id`,
          [BILLING_CONSUMER_NAME, ev.id],
        );
        if (dedup.rows.length === 0) {
          await client.query('COMMIT');
          skipped += 1;
          continue;
        }

        const bRes = await client.query<{
          id: string;
          provider_id: string;
          state: string;
          agreement_snapshot: Record<string, unknown>;
        }>(
          `SELECT id, provider_id, state, agreement_snapshot
           FROM bookkaro.bookings
           WHERE id = $1
           FOR SHARE`,
          [ev.aggregate_id],
        );

        if (bRes.rows.length === 0 || bRes.rows[0]!.state !== 'COMPLETED') {
          skipped += 1;
        } else {
          const booking = bRes.rows[0]!;
          const mode = booking.agreement_snapshot?.mode;
          if (mode === 'SUBSCRIPTION') {
            skipped += 1;
          } else if (mode === 'COMMISSION') {
            accrued += 1;
          } else {
            await client.query(
              `INSERT INTO bookkaro.billing_exceptions (
                 provider_id, booking_id, outbox_event_id, exception_code, details
               ) VALUES ($1, $2, $3, 'MISSING_AGREEMENT_SNAPSHOT', 'BookingCompleted lacks valid agreement mode snapshot.')
               ON CONFLICT DO NOTHING`,
              [booking.provider_id, booking.id, ev.id],
            );
            blocked += 1;
          }
        }

        await client.query(
          `INSERT INTO bookkaro.billing_consumer_checkpoints (
             consumer_name, last_event_created_at, last_outbox_event_id, updated_at
           ) VALUES ($1, $2, $3, now())
           ON CONFLICT (consumer_name) DO UPDATE
             SET last_event_created_at = GREATEST(bookkaro.billing_consumer_checkpoints.last_event_created_at, EXCLUDED.last_event_created_at),
                 last_outbox_event_id = EXCLUDED.last_outbox_event_id,
                 updated_at = now()`,
          [BILLING_CONSUMER_NAME, ev.created_at, ev.id],
        );

        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return {
      scanned: eventsRes.rows.length,
      accrued,
      blocked,
      skipped,
    };
  } finally {
    client.release();
  }
}
