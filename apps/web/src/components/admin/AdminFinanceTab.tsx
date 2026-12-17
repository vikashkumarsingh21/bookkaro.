'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatInrFromPaise } from '@bookkaro/contracts';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from './useAdminApi';

interface FinanceOverview {
  plans: Array<{ id: string; plan_code: string; version: number; mode: string; status: string }>;
  agreements: Array<{
    id: string;
    provider_id: string;
    provider_name: string;
    rate_fraction: string | null;
    subscription_minor: string | null;
    model_type?: 'SUBSCRIPTION' | 'COMMISSION' | null;
    subscription_tier?: string | null;
    monthly_fee_minor?: string | null;
    commission_rate_bps?: number | null;
    billing_status?: 'ACTIVE' | 'GRACE_PERIOD' | 'PAUSED_OVERDUE' | null;
    status: string;
    version: number;
  }>;
  invoices: Array<{
    id: string;
    invoice_ref: string;
    provider_name: string;
    kind: string;
    total_minor: string;
    status: string;
    version: number;
  }>;
  receipts: Array<{
    id: string;
    external_reference: string;
    amount_minor: string;
    reconciliation_state: string;
  }>;
  issuerConfig: {
    legal_name: string;
    tax_treatment: string;
    gstin: string | null;
  } | null;
}

export function AdminFinanceTab() {
  const { request } = useAdminApi();
  const [data, setData] = useState<FinanceOverview | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await request<FinanceOverview>('/ops/finance/overview');
    if (res.ok) setData(res.data);
    else setNotice(res.error.message);
  }, [request]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runSubscriptionBilling(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setNotice('');
    const res = await request('/finance/billing-runs/subscription', {
      method: 'POST',
      body: {
        providerId: String(form.get('providerId') ?? ''),
        periodStart: String(form.get('periodStart') ?? ''),
        periodEnd: String(form.get('periodEnd') ?? ''),
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Subscription billing run completed.');
    await load();
  }

  async function issueInvoice(inv: FinanceOverview['invoices'][number]) {
    setNotice('');
    const res = await request(`/finance/invoices/${inv.id}/issue`, {
      method: 'POST',
      body: { expectedVersion: inv.version },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice(`Invoice ${inv.invoice_ref} issued.`);
    await load();
  }

  async function markInvoicePaid(inv: FinanceOverview['invoices'][number]) {
    setNotice('');
    const res = await request(`/admin/finance/invoices/${inv.id}/mark-paid`, {
      method: 'POST',
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice(`Invoice ${inv.invoice_ref} marked PAID and provider reactivated to ACTIVE.`);
    await load();
  }

  const issuerBlocked =
    !data?.issuerConfig || data.issuerConfig.tax_treatment === 'UNCONFIGURED';

  return (
    <section aria-labelledby="admin-finance-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="admin-finance-heading" style={{ margin: 0 }}>
        Finance, Agreements &amp; Billing
      </h2>

      {data && (
        <div
          className="bk-admin-card"
          role="region"
          aria-label="Billing issuer configuration status"
          style={{
            borderColor: issuerBlocked ? 'var(--bk-status-requested-border)' : 'var(--bk-primary)',
            background: issuerBlocked ? 'var(--bk-status-requested-bg)' : 'var(--bk-sage)',
          }}
        >
          <strong>Billing Issuer Config: </strong>
          {data.issuerConfig ? (
            <>
              {data.issuerConfig.legal_name} · Tax treatment: {data.issuerConfig.tax_treatment}
              {data.issuerConfig.gstin ? ` · GSTIN ${data.issuerConfig.gstin}` : ''}
            </>
          ) : (
            'UNCONFIGURED — Invoice issuance is blocked until billing_issuer_configs has an approved active row.'
          )}
        </div>
      )}

      {notice && <p role="status">{notice}</p>}

      <form className="bk-live-form" onSubmit={(e) => void runSubscriptionBilling(e)}>
        <h3 style={{ margin: 0 }}>Run Subscription Billing Period</h3>
        <label>
          Provider ID
          <input name="providerId" required />
        </label>
        <label>
          Period Start (YYYY-MM-DD)
          <input name="periodStart" type="date" required />
        </label>
        <label>
          Period End (YYYY-MM-DD)
          <input name="periodEnd" type="date" required />
        </label>
        <button className="bk-btn bk-btn--primary" type="submit">
          Generate Draft Invoice
        </button>
      </form>

      {data && (
        <>
          <div className="bk-admin-card">
            <h3 style={{ marginTop: 0 }}>Provider Agreements ({data.agreements.length})</h3>
            <table className="bk-table">
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Commercial Model</th>
                  <th>Terms</th>
                  <th>Billing Status</th>
                  <th>Agreement</th>
                </tr>
              </thead>
              <tbody>
                {data.agreements.map((a) => {
                  const model = a.model_type ?? (a.subscription_minor !== null ? 'SUBSCRIPTION' : 'COMMISSION');
                  const billingStatus = a.billing_status ?? 'ACTIVE';
                  const monthlyMinor = a.monthly_fee_minor ?? a.subscription_minor;
                  const pct =
                    a.commission_rate_bps !== null && a.commission_rate_bps !== undefined
                      ? (a.commission_rate_bps / 100).toFixed(2).replace(/\.00$/, '')
                      : String(Number(a.rate_fraction ?? 0) * 100);
                  return (
                    <tr key={a.id}>
                      <td data-label="Provider">{a.provider_name}</td>
                      <td data-label="Model">
                        <StatusBadge
                          tone={model === 'SUBSCRIPTION' ? 'confirmed' : 'demo'}
                          label={model}
                        />
                      </td>
                      <td data-label="Terms" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {model === 'SUBSCRIPTION'
                          ? `${a.subscription_tier ?? 'SUBSCRIPTION'} · ${formatInrFromPaise(Number(monthlyMinor ?? 0))} / mo`
                          : `${pct}% per completed booking`}
                      </td>
                      <td data-label="Billing Status">
                        <StatusBadge
                          tone={
                            billingStatus === 'ACTIVE'
                              ? 'confirmed'
                              : billingStatus === 'PAUSED_OVERDUE'
                                ? 'error'
                                : 'requested'
                          }
                          label={billingStatus}
                        />
                      </td>
                      <td data-label="Agreement">
                        <StatusBadge
                          tone={a.status === 'ACTIVE' ? 'confirmed' : 'requested'}
                          label={a.status}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="bk-admin-card">
            <h3 style={{ marginTop: 0 }}>Provider Invoices ({data.invoices.length})</h3>
            <table className="bk-table">
              <thead>
                <tr>
                  <th>Ref</th>
                  <th>Provider</th>
                  <th>Kind</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td data-label="Ref">{inv.invoice_ref}</td>
                    <td data-label="Provider">{inv.provider_name}</td>
                    <td data-label="Kind">{inv.kind}</td>
                    <td data-label="Total" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatInrFromPaise(Number(inv.total_minor))}
                    </td>
                    <td data-label="Status">
                      <StatusBadge
                        tone={
                          inv.status === 'PAID'
                            ? 'confirmed'
                            : inv.status === 'OVERDUE'
                              ? 'error'
                              : 'requested'
                        }
                        label={inv.status}
                      />
                    </td>
                    <td data-label="Action">
                      <div className="bk-admin-row-actions">
                        {inv.status === 'DRAFT' && (
                          <button
                            type="button"
                            className="bk-btn bk-btn--primary"
                            onClick={() => void issueInvoice(inv)}
                          >
                            Issue Invoice
                          </button>
                        )}
                        {(inv.status === 'ISSUED' || inv.status === 'OVERDUE') && (
                          <button
                            type="button"
                            className="bk-btn bk-btn--primary"
                            onClick={() => void markInvoicePaid(inv)}
                          >
                            Mark Paid &amp; Reactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bk-admin-card">
            <h3 style={{ marginTop: 0 }}>Provider Receipts ({data.receipts.length})</h3>
            <table className="bk-table">
              <thead>
                <tr>
                  <th>External Ref</th>
                  <th>Amount</th>
                  <th>Reconciliation</th>
                </tr>
              </thead>
              <tbody>
                {data.receipts.map((r) => (
                  <tr key={r.id}>
                    <td data-label="External Ref">{r.external_reference}</td>
                    <td data-label="Amount">{formatInrFromPaise(Number(r.amount_minor))}</td>
                    <td data-label="Reconciliation">{r.reconciliation_state}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
