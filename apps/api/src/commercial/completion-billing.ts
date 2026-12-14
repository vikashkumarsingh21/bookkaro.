import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { LaunchCategory } from '@bookkaro/contracts';
import { evaluateCompletionBillingEligibility } from './money-engine.js';
export async function processCompletionOutboxEvent(
  client: PoolClient,
  event: {
    id: string;
    aggregate_id: string;
    aggregate_version: number;
    event_type: string;
    created_at: string;
    payload: Record<string, unknown>;
  },
): Promise<{
  outcome:
    | 'ACCRUED'
    | 'INELIGIBLE_SUBSCRIPTION'
    | 'INELIGIBLE_STATE'
    | 'BLOCKED_EXCEPTION'
    | 'ALREADY_PROCESSED';
}> {
  if (event.event_type !== 'BookingCompleted') {
    return { outcome: 'INELIGIBLE_STATE' };
  }

  const bookingRes = await client.query<{
    id: string;
    provider_id: string;
    category_code: LaunchCategory;
    state: string;
    agreement_snapshot: Record<string, unknown>;
    price_snapshot: Record<string, unknown>;
  }>(
    `SELECT id, provider_id, category_code, state, agreement_snapshot, price_snapshot
       FROM bookkaro.bookings
       WHERE id = $1
       FOR SHARE`,
    [event.aggregate_id],
  );
  if (bookingRes.rows.length === 0) {
    return { outcome: 'INELIGIBLE_STATE' };
  }
  const booking = bookingRes.rows[0]!;

  const existing = await client.query<{ id: string }>(
    `SELECT id FROM bookkaro.financial_line_entries
       WHERE booking_id = $1 AND line_type = 'COMMISSION_ACCRUAL'`,
    [booking.id],
  );
  if (existing.rows.length > 0) {
    return { outcome: 'ALREADY_PROCESSED' };
  }

  const payload = event.payload ?? {};
  if (booking.agreement_snapshot.mode === 'COMMISSION' && !payload.billComponents) {
    await client.query(
      `INSERT INTO bookkaro.billing_exceptions
        (provider_id,booking_id,outbox_event_id,exception_code,details)
        VALUES ($1,$2,$3,'MISSING_BILL_COMPONENTS','Approved category-specific bill components require reconciliation.')
        ON CONFLICT DO NOTHING`,
      [booking.provider_id, booking.id, event.id],
    );
    return { outcome: 'BLOCKED_EXCEPTION' };
  }
  const result = evaluateCompletionBillingEligibility({
    bookingId: booking.id,
    providerId: booking.provider_id,
    categoryCode: booking.category_code,
    bookingState: booking.state,
    completionVersion:
      typeof payload.completionVersion === 'number' ? payload.completionVersion : null,
    finalBillVersion:
      typeof payload.finalBillVersion === 'number' ? payload.finalBillVersion : null,
    expectedFinalBillVersion:
      typeof payload.expectedFinalBillVersion === 'number'
        ? payload.expectedFinalBillVersion
        : null,
    fulfilmentEvidenceVerified: Boolean(payload.fulfilmentEvidenceVerified),
    agreementSnapshot: booking.agreement_snapshot as {
      agreementId?: string;
      planVersionId?: string;
      mode?: 'SUBSCRIPTION' | 'COMMISSION';
      rateFraction?: string | null;
      roundingMode?: 'HALF_UP' | 'HALF_EVEN' | 'FLOOR' | 'CEIL';
      includeExtras?: boolean;
      includeRestaurantMeals?: boolean;
    },
    billComponents: (payload.billComponents as Record<string, number>) ?? {},
  });

  if (result.classification === 'INELIGIBLE_STATE') {
    return { outcome: 'INELIGIBLE_STATE' };
  }

  if (result.classification === 'INELIGIBLE_SUBSCRIPTION') {
    await client.query(
      `INSERT INTO bookkaro.billing_consumer_checkpoints (
           consumer_name, last_event_created_at, last_outbox_event_id, updated_at
         ) VALUES ('BILLING_LEDGER_CONSUMER', $1, $2, now())
         ON CONFLICT (consumer_name) DO UPDATE
           SET last_event_created_at = GREATEST(bookkaro.billing_consumer_checkpoints.last_event_created_at, EXCLUDED.last_event_created_at),
               last_outbox_event_id = EXCLUDED.last_outbox_event_id,
               updated_at = now()`,
      [event.created_at, event.id],
    );
    return { outcome: 'INELIGIBLE_SUBSCRIPTION' };
  }

  if (result.classification === 'BLOCKED_EXCEPTION') {
    await client.query(
      `INSERT INTO bookkaro.billing_exceptions (
           provider_id, booking_id, outbox_event_id, exception_code, details
         ) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING`,
      [booking.provider_id, booking.id, event.id, result.exceptionCode, result.details],
    );
    return { outcome: 'BLOCKED_EXCEPTION' };
  }

  const entryRef = `FLE-${randomBytes(5).toString('hex').toUpperCase()}`;
  const opKey = `completion:${booking.id}`;
  await client.query(
    `INSERT INTO bookkaro.financial_line_entries (
         entry_ref, provider_id, currency, line_type, amount_minor, booking_id,
         agreement_id, plan_version_id, source_event_id, source_operation_key,
         completion_version, final_bill_version, eligible_base_minor,
         component_breakdown, rate_fraction, rounding_rule, calculation_version
       ) VALUES ($1, $2, 'INR', 'COMMISSION_ACCRUAL', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14::jsonb, 'v1')
       ON CONFLICT DO NOTHING`,
    [
      entryRef,
      booking.provider_id,
      result.commissionMinor,
      booking.id,
      result.agreementId,
      result.planVersionId,
      event.id,
      opKey,
      typeof payload.completionVersion === 'number' ? payload.completionVersion : null,
      typeof payload.finalBillVersion === 'number' ? payload.finalBillVersion : null,
      result.eligibleBaseMinor,
      JSON.stringify(result.componentBreakdown),
      result.rateFraction,
      JSON.stringify({ mode: result.roundingMode, scale: 0 }),
    ],
  );

  await client.query(
    `INSERT INTO bookkaro.billing_consumer_checkpoints (
         consumer_name, last_event_created_at, last_outbox_event_id, updated_at
       ) VALUES ('BILLING_LEDGER_CONSUMER', $1, $2, now())
       ON CONFLICT (consumer_name) DO UPDATE
         SET last_event_created_at = GREATEST(bookkaro.billing_consumer_checkpoints.last_event_created_at, EXCLUDED.last_event_created_at),
             last_outbox_event_id = EXCLUDED.last_outbox_event_id,
             updated_at = now()`,
    [event.created_at, event.id],
  );

  return { outcome: 'ACCRUED' };
}
