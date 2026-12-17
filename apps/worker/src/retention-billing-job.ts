import type pg from 'pg';

export async function purgeExpiredTempUploadsAndRetention(pool: pg.Pool): Promise<{
  purgedTempDocs: number;
  purgedIdempotency: number;
}> {
  const docsRes = await pool.query(
    `UPDATE bookkaro.provider_documents
     SET upload_status = 'PURGED',
         updated_at = now()
     WHERE upload_status IN ('UPLOAD_PENDING', 'QUARANTINED')
       AND created_at <= now() - interval '24 hours'`,
  );

  const idemRes = await pool.query(
    `DELETE FROM bookkaro.idempotency_records
     WHERE retention_until <= now()`,
  );

  return {
    purgedTempDocs: docsRes.rowCount ?? 0,
    purgedIdempotency: idemRes.rowCount ?? 0,
  };
}

export async function runScheduledMonthlySubscriptionBilling(pool: pg.Pool): Promise<{
  draftedInvoices: number;
}> {
  const res = await pool.query(
    `WITH period AS (
       SELECT
         date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date AS period_start,
         (date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') + interval '1 month')::date AS period_end
     ),
     candidates AS (
       SELECT
         pa.id AS agreement_id,
         pa.provider_id,
         pa.subscription_minor,
         p.period_start,
         p.period_end
       FROM bookkaro.provider_agreements pa
       JOIN bookkaro.commercial_plan_versions cpv ON cpv.id = pa.plan_version_id
       CROSS JOIN period p
       WHERE pa.status = 'ACTIVE'
         AND cpv.mode = 'SUBSCRIPTION'
         AND pa.subscription_minor IS NOT NULL
         AND pa.effective_range @> now()
     )
     INSERT INTO bookkaro.provider_invoices (
       invoice_ref, provider_id, agreement_id, billing_period, billing_timezone,
       kind, currency, status, subtotal_minor, tax_minor, total_minor, due_at
     )
     SELECT
       'INV-SUB-' || to_char(c.period_start, 'YYYYMM') || '-' || upper(substr(replace(c.provider_id::text, '-', ''), 1, 6)),
       c.provider_id,
       c.agreement_id,
       daterange(c.period_start, c.period_end, '[)'),
       'Asia/Kolkata',
       'SUBSCRIPTION',
       'INR',
       'DRAFT',
       c.subscription_minor,
       0,
       c.subscription_minor,
       (c.period_end::timestamp AT TIME ZONE 'Asia/Kolkata') + interval '7 days'
     FROM candidates c
     ON CONFLICT (provider_id, agreement_id, billing_period, kind) DO NOTHING`,
  );

  return { draftedInvoices: res.rowCount ?? 0 };
}

export async function enforceOverdueInvoicesAndGracePeriods(pool: pg.Pool): Promise<{
  gracePeriodProviders: number;
  pausedOverdueProviders: number;
}> {
  const graceRes = await pool.query(
    `UPDATE bookkaro.provider_agreements pa
     SET billing_status = 'GRACE_PERIOD',
         updated_at = now()
     FROM bookkaro.provider_invoices pi
     WHERE pi.provider_id = pa.provider_id
       AND pa.status = 'ACTIVE'
       AND pa.billing_status = 'ACTIVE'
       AND pi.status = 'ISSUED'
       AND pi.kind IN ('SUBSCRIPTION', 'COMMISSION')
       AND COALESCE(pi.due_at, pi.due_date::timestamptz) IS NOT NULL
       AND COALESCE(pi.due_at, pi.due_date::timestamptz) < now()
       AND COALESCE(pi.due_at, pi.due_date::timestamptz) + make_interval(days => COALESCE(pa.grace_period_days, 7)) >= now()
       AND pi.total_minor > COALESCE(
         (SELECT SUM(ra.allocated_minor) FROM bookkaro.receipt_allocations ra WHERE ra.invoice_id = pi.id),
         0
       )`,
  );

  const client = await pool.connect();
  let pausedCount = 0;
  try {
    await client.query('BEGIN');
    const overdueRes = await client.query<{
      invoice_id: string;
      invoice_ref: string;
      provider_id: string;
      invoice_status: string;
      billing_status: string;
    }>(
      `SELECT pi.id AS invoice_id, pi.invoice_ref, pi.provider_id,
              pi.status AS invoice_status, pa.billing_status
       FROM bookkaro.provider_invoices pi
       JOIN bookkaro.provider_agreements pa
         ON pa.provider_id = pi.provider_id AND pa.status = 'ACTIVE'
       WHERE pi.status IN ('ISSUED', 'OVERDUE')
         AND pi.kind IN ('SUBSCRIPTION', 'COMMISSION')
         AND COALESCE(pi.due_at, pi.due_date::timestamptz) IS NOT NULL
         AND COALESCE(pi.due_at, pi.due_date::timestamptz) + make_interval(days => COALESCE(pa.grace_period_days, 7)) < now()
         AND (pi.status = 'ISSUED' OR pa.billing_status <> 'PAUSED_OVERDUE')
         AND pi.total_minor > COALESCE(
           (SELECT SUM(ra.allocated_minor) FROM bookkaro.receipt_allocations ra WHERE ra.invoice_id = pi.id),
           0
         )
       FOR UPDATE OF pi, pa`,
    );

    for (const row of overdueRes.rows) {
      if (row.invoice_status === 'ISSUED') {
        await client.query(
          `UPDATE bookkaro.provider_invoices
           SET status = 'OVERDUE',
               version = version + 1,
               updated_at = now()
           WHERE id = $1`,
          [row.invoice_id],
        );
      }

      if (row.billing_status !== 'PAUSED_OVERDUE') {
        await client.query(
          `UPDATE bookkaro.provider_agreements
           SET billing_status = 'PAUSED_OVERDUE',
               updated_at = now()
           WHERE provider_id = $1 AND status = 'ACTIVE'`,
          [row.provider_id],
        );
        await client.query(
          `INSERT INTO bookkaro.outbox_events (
             aggregate_id, aggregate_type, aggregate_version, event_type, payload
           ) VALUES ($1, 'PROVIDER', 1, 'ProviderBillingPausedOverdue', $2::jsonb)`,
          [
            row.provider_id,
            JSON.stringify({
              providerId: row.provider_id,
              invoiceId: row.invoice_id,
              invoiceRef: row.invoice_ref,
            }),
          ],
        );
        pausedCount += 1;
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }

  return {
    gracePeriodProviders: graceRes.rowCount ?? 0,
    pausedOverdueProviders: pausedCount,
  };
}
