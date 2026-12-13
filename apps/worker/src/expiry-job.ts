import type { Pool } from 'pg';

export async function expireOverdueRequests(pool: Pool, batchSize = 50): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const overdueRes = await client.query<{
      id: string;
      booking_ref: string;
      provider_id: string;
      branch_id: string;
      version: number;
    }>(
      `SELECT id, booking_ref, provider_id, branch_id, version
       FROM bookkaro.bookings
       WHERE state = 'REQUESTED' AND response_deadline <= now()
       ORDER BY response_deadline ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [batchSize],
    );

    for (const row of overdueRes.rows) {
      const nextVersion = row.version + 1;
      await client.query(
        `UPDATE bookkaro.bookings
         SET state = 'EXPIRED', version = $2, updated_at = now()
         WHERE id = $1 AND state = 'REQUESTED'`,
        [row.id, nextVersion],
      );

      await client.query(
        `INSERT INTO bookkaro.booking_events (
           booking_id, provider_id, branch_id, aggregate_version, event_type,
           actor_id, actor_role, previous_state, new_state, reason
         ) VALUES ($1, $2, $3, $4, 'BOOKING_EXPIRED', NULL, 'EXPIRY_WORKER', 'REQUESTED', 'EXPIRED', 'Response deadline elapsed')`,
        [row.id, row.provider_id, row.branch_id, nextVersion],
      );

      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'BOOKING', $2, 'BookingExpired', $3::jsonb)
         ON CONFLICT (aggregate_id, aggregate_version, event_type) DO NOTHING`,
        [
          row.id,
          nextVersion,
          JSON.stringify({ bookingId: row.id, bookingRef: row.booking_ref }),
        ],
      );
    }

    await client.query('COMMIT');
    return overdueRes.rows.length;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function expireOverdueAmendments(pool: Pool, batchSize = 50): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const overdue = await client.query<{ id: string; booking_id: string; amendment_version: number }>(
      `SELECT id, booking_id, amendment_version
       FROM bookkaro.booking_amendments
       WHERE status IN ('PENDING_APPROVAL', 'READY_TO_APPLY') AND expires_at <= now()
       ORDER BY expires_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [batchSize],
    );

    for (const row of overdue.rows) {
      const nextVer = row.amendment_version + 1;
      await client.query(
        `UPDATE bookkaro.booking_amendments
         SET status = 'EXPIRED', amendment_version = $2, updated_at = now()
         WHERE id = $1`,
        [row.id, nextVer],
      );
      await client.query(
        `INSERT INTO bookkaro.outbox_events (
           aggregate_id, aggregate_type, aggregate_version, event_type, payload
         ) VALUES ($1, 'AMENDMENT', $2, 'AmendmentExpired', $3::jsonb)
         ON CONFLICT (aggregate_id, aggregate_version, event_type) DO NOTHING`,
        [row.id, nextVer, JSON.stringify({ amendmentId: row.id, bookingId: row.booking_id })],
      );
    }

    await client.query('COMMIT');
    return overdue.rows.length;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
