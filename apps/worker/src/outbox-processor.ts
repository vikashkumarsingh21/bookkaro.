import type { Pool, PoolClient } from 'pg';

export interface OutboxRow {
  id: string;
  aggregate_id: string;
  aggregate_type: string;
  aggregate_version: number;
  event_type: string;
  payload: Record<string, unknown>;
  attempts: number;
}

export function computeBackoffSeconds(attempts: number): number {
  return Math.min(300, 5 * Math.pow(2, Math.max(0, attempts)));
}

export async function claimAndProcessOutboxBatch(
  pool: Pool,
  workerId: string,
  consumerName: string,
  handler: (event: OutboxRow, client: PoolClient) => Promise<void>,
  batchSize = 25,
): Promise<{ claimed: number; delivered: number; failed: number }> {
  const claimClient = await pool.connect();
  let claimedRows: OutboxRow[] = [];

  try {
    await claimClient.query('BEGIN');
    const res = await claimClient.query<OutboxRow>(
      `UPDATE bookkaro.outbox_events
       SET locked_by = $1,
           lease_until = now() + interval '60 seconds'
       WHERE id IN (
         SELECT id
         FROM bookkaro.outbox_events
         WHERE delivered_at IS NULL
           AND dead_lettered_at IS NULL
           AND available_at <= now()
           AND (lease_until IS NULL OR lease_until < now())
         ORDER BY available_at ASC, created_at ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id, aggregate_id, aggregate_type, aggregate_version, event_type, payload, attempts`,
      [workerId, batchSize],
    );
    claimedRows = res.rows;
    await claimClient.query('COMMIT');
  } catch (err) {
    await claimClient.query('ROLLBACK');
    throw err;
  } finally {
    claimClient.release();
  }

  let delivered = 0;
  let failed = 0;

  for (const row of claimedRows) {
    const procClient = await pool.connect();
    try {
      await procClient.query('BEGIN');
      const owned = await procClient.query(
        'SELECT id FROM bookkaro.outbox_events WHERE id=$1 AND locked_by=$2 AND delivered_at IS NULL FOR UPDATE',
        [row.id, workerId],
      );
      if (!owned.rowCount) {
        await procClient.query('ROLLBACK');
        continue;
      }
      const dedupRes = await procClient.query(
        `INSERT INTO bookkaro.outbox_consumer_dedup (consumer_name, outbox_event_id)
         VALUES ($1, $2)
         ON CONFLICT (consumer_name, outbox_event_id) DO NOTHING
         RETURNING outbox_event_id`,
        [consumerName, row.id],
      );

      if (dedupRes.rows.length > 0) {
        await handler(row, procClient);
      }

      await procClient.query(
        `UPDATE bookkaro.outbox_events
         SET delivered_at = now(), locked_by = NULL, lease_until = NULL
         WHERE id = $1`,
        [row.id],
      );
      await procClient.query('COMMIT');
      delivered += 1;
    } catch (err) {
      await procClient.query('ROLLBACK');
      failed += 1;
      const nextAttempts = row.attempts + 1;
      const backoffSec = computeBackoffSeconds(nextAttempts);
      const isDead = nextAttempts >= 5;
      await procClient.query(
        `UPDATE bookkaro.outbox_events
         SET attempts = $2,
             last_error = $3,
             locked_by = NULL,
             lease_until = NULL,
             available_at = now() + ($4 || ' seconds')::interval,
             dead_lettered_at = CASE WHEN $5 THEN now() ELSE NULL END
         WHERE id = $1 AND locked_by=$6 AND delivered_at IS NULL`,
        [
          row.id,
          nextAttempts,
          err instanceof Error ? err.message.slice(0, 500) : 'Unknown error',
          String(backoffSec),
          isDead,
          workerId,
        ],
      );
    } finally {
      procClient.release();
    }
  }

  return { claimed: claimedRows.length, delivered, failed };
}
