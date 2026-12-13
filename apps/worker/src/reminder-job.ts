import type { Pool } from 'pg';

export type ReminderStage = 'FIRST_REMINDER' | 'PRE_EXPIRY_WARNING';

export function isReminderEligible(params: {
  bookingState: string;
  responseDeadlineMs: number;
  dbNowMs: number;
}): boolean {
  return params.bookingState === 'REQUESTED' && params.responseDeadlineMs > params.dbNowMs;
}

/**
 * Schedules durable provider request reminders for active REQUESTED bookings
 * whose stored response_deadline is still in the future, deduplicated by
 * (booking_id, deadline_snapshot, reminder_stage).
 * Suppresses stale reminders when bookings become terminal or overdue.
 */
export async function scheduleProviderReminders(
  pool: Pool,
  leadMinutesBeforeDeadline = 10,
): Promise<{ scheduled: number; suppressed: number }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Suppress any previously scheduled reminders for bookings that are no longer REQUESTED or are past deadline
    const supRes = await client.query(
      `UPDATE bookkaro.provider_request_reminders r
       SET status = 'SUPPRESSED'
       FROM bookkaro.bookings b
       WHERE b.id = r.booking_id
         AND r.status = 'SCHEDULED'
         AND (b.state <> 'REQUESTED' OR b.response_deadline <= now())`,
    );

    // Schedule PRE_EXPIRY_WARNING for active REQUESTED bookings within leadMinutesBeforeDeadline
    const insRes = await client.query(
      `INSERT INTO bookkaro.provider_request_reminders (
         booking_id, deadline_snapshot, reminder_stage, status
       )
       SELECT b.id, b.response_deadline, 'PRE_EXPIRY_WARNING', 'SCHEDULED'
       FROM bookkaro.bookings b
       WHERE b.state = 'REQUESTED'
         AND b.response_deadline > now()
         AND b.response_deadline <= now() + ($1 || ' minutes')::interval
       ON CONFLICT (booking_id, deadline_snapshot, reminder_stage) DO NOTHING`,
      [String(leadMinutesBeforeDeadline)],
    );

    await client.query('COMMIT');
    return {
      scheduled: insRes.rowCount ?? 0,
      suppressed: supRes.rowCount ?? 0,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
