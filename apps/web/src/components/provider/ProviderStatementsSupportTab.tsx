'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatInrFromPaise } from '@bookkaro/contracts';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from '../admin/useAdminApi';

interface InvoiceRow {
  id: string;
  invoice_ref: string;
  kind: string;
  total_minor: string;
  status: string;
  due_at: string | null;
}

interface TicketRow {
  id: string;
  ticket_ref: string;
  issue_category: string;
  status: string;
}

interface AgreementSummary {
  id: string;
  rate_fraction: string | null;
  subscription_minor: string | null;
  model_type?: 'SUBSCRIPTION' | 'COMMISSION' | null;
  subscription_tier?: string | null;
  monthly_fee_minor?: string | null;
  commission_rate_bps?: number | null;
  onboarding_fee_minor?: string | null;
  billing_status?: 'ACTIVE' | 'GRACE_PERIOD' | 'PAUSED_OVERDUE' | null;
  grace_period_days?: number | null;
  status: string;
}

interface LedgerEntryRow {
  id: string;
  entry_ref: string;
  line_type: string;
  amount_minor: string;
  booking_id: string | null;
  eligible_base_minor: string | null;
  rate_fraction: string | null;
  period_key: string | null;
  created_at: string;
}

export function ProviderStatementsSupportTab({
  providerId,
  canViewStatements,
}: {
  providerId: string;
  canViewStatements: boolean;
}) {
  const { request } = useAdminApi();
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [agreements, setAgreements] = useState<AgreementSummary[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntryRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const ticketRes = await request<{ tickets: TicketRow[] }>(`/tickets?providerId=${providerId}`);
    if (ticketRes.ok) setTickets(ticketRes.data.tickets);
    if (canViewStatements) {
      const invRes = await request<{
        invoices: InvoiceRow[];
        agreements: AgreementSummary[];
        ledgerEntries?: LedgerEntryRow[];
      }>(`/providers/${providerId}/invoices`);
      if (invRes.ok) {
        setInvoices(invRes.data.invoices);
        setAgreements(invRes.data.agreements ?? []);
        setLedgerEntries(invRes.data.ledgerEntries ?? []);
      }
    }
  }, [canViewStatements, providerId, request]);

  function downloadCsvStatement() {
    const escapeCell = (val: string) => {
      const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const header = ['RecordType', 'Reference', 'Category', 'AmountINR', 'StatusOrPeriod', 'Date'];
    const rows = [
      ...invoices.map((inv) => [
        'INVOICE',
        inv.invoice_ref,
        inv.kind,
        (Number(inv.total_minor) / 100).toFixed(2),
        inv.status,
        inv.due_at ?? '',
      ]),
      ...ledgerEntries.map((le) => [
        'LEDGER',
        le.entry_ref,
        le.line_type,
        (Number(le.amount_minor) / 100).toFixed(2),
        le.period_key ?? '',
        le.created_at,
      ]),
    ];
    const csv = [header, ...rows].map((r) => r.map((c) => escapeCell(String(c))).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bookkaro-statement-${providerId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    void load();
  }, [load]);

  async function disputeInvoice(invoiceId: string) {
    const reason = window.prompt('Enter billing dispute reason:');
    if (!reason?.trim()) return;
    setNotice('');
    const res = await request(`/providers/${providerId}/billing-disputes`, {
      method: 'POST',
      body: { invoiceId, reason: reason.trim() },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Billing dispute opened.');
    await load();
  }

  async function createTicket(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setNotice('');
    const res = await request('/tickets', {
      method: 'POST',
      idempotencyKey: `prov-tkt-${String(Date.now())}`,
      body: {
        providerId,
        issueCategory: String(form.get('issueCategory') ?? 'GENERAL'),
        summary: String(form.get('summary') ?? ''),
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    e.currentTarget.reset();
    setNotice('Support ticket created.');
    await load();
  }

  return (
    <section aria-labelledby="provider-statements-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="provider-statements-heading" style={{ margin: 0 }}>
        {canViewStatements ? 'Statements & Support' : 'Support'}
      </h2>
      {notice && <p role="status">{notice}</p>}

      {canViewStatements && agreements.length > 0 && (
        <div className="bk-admin-card" style={{ display: 'grid', gap: '0.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3 style={{ margin: 0 }}>Active Commercial Plan</h3>
            <button
              type="button"
              className="bk-btn bk-btn--secondary"
              onClick={downloadCsvStatement}
            >
              Download CSV Statement
            </button>
          </div>
          {agreements.map((ag) => {
            const model = ag.model_type ?? (ag.subscription_minor !== null ? 'SUBSCRIPTION' : 'COMMISSION');
            const billingStatus = ag.billing_status ?? 'ACTIVE';
            const monthlyMinor = ag.monthly_fee_minor ?? ag.subscription_minor ?? '0';
            const ratePct =
              ag.commission_rate_bps !== null && ag.commission_rate_bps !== undefined
                ? (ag.commission_rate_bps / 100).toFixed(2).replace(/\.00$/, '')
                : String(Number(ag.rate_fraction ?? 0) * 100);
            const nextDue = invoices.find((i) => i.status === 'ISSUED' || i.status === 'OVERDUE')?.due_at;
            return (
              <div key={ag.id} style={{ display: 'grid', gap: '0.35rem', fontVariantNumeric: 'tabular-nums' }}>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <strong>{model === 'SUBSCRIPTION' ? 'Monthly Subscription' : 'Commission Per Completed Booking'}:</strong>
                  <span>
                    {model === 'SUBSCRIPTION'
                      ? `${ag.subscription_tier ?? 'SUBSCRIPTION'} · ${formatInrFromPaise(Number(monthlyMinor))} / month (0% booking commission)`
                      : `${ratePct}% per eligible completed booking (₹0 monthly fee)`}
                  </span>
                  <StatusBadge
                    tone={
                      billingStatus === 'ACTIVE'
                        ? 'confirmed'
                        : billingStatus === 'PAUSED_OVERDUE'
                          ? 'error'
                          : 'requested'
                    }
                    label={`Billing: ${billingStatus}`}
                  />
                </div>
                {nextDue && (
                  <span style={{ fontSize: '0.85rem', color: 'var(--bk-text-secondary)' }}>
                    Next / Open Invoice Due: {new Date(nextDue).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {canViewStatements && (
        <div className="bk-admin-card">
          <h3 style={{ marginTop: 0 }}>Monthly Invoices &amp; Statements</h3>
          <table className="bk-table">
            <thead>
              <tr>
                <th>Ref</th>
                <th>Kind</th>
                <th>Total</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td data-label="Ref">{inv.invoice_ref}</td>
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
                    {(inv.status === 'ISSUED' || inv.status === 'OVERDUE') && (
                      <button
                        type="button"
                        className="bk-btn bk-btn--secondary"
                        onClick={() => void disputeInvoice(inv.id)}
                      >
                        Dispute
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {invoices.length === 0 && (
                <tr>
                  <td colSpan={5}>No provider invoices issued yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {canViewStatements && (
        <div className="bk-admin-card">
          <h3 style={{ marginTop: 0 }}>Completed-Booking Commission &amp; Fee Ledger ({ledgerEntries.length})</h3>
          <table className="bk-table">
            <thead>
              <tr>
                <th>Entry Ref</th>
                <th>Type</th>
                <th>Eligible Base</th>
                <th>Amount</th>
                <th>Period</th>
              </tr>
            </thead>
            <tbody>
              {ledgerEntries.map((le) => (
                <tr key={le.id}>
                  <td data-label="Entry Ref">{le.entry_ref}</td>
                  <td data-label="Type">{le.line_type}</td>
                  <td data-label="Eligible Base" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {le.eligible_base_minor !== null
                      ? formatInrFromPaise(Number(le.eligible_base_minor))
                      : '—'}
                  </td>
                  <td data-label="Amount" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatInrFromPaise(Number(le.amount_minor))}
                  </td>
                  <td data-label="Period">{le.period_key ?? 'Unbilled'}</td>
                </tr>
              ))}
              {ledgerEntries.length === 0 && (
                <tr>
                  <td colSpan={5}>No commission or fee ledger entries recorded yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <form className="bk-live-form" onSubmit={(e) => void createTicket(e)}>
        <h3 style={{ margin: 0 }}>Open Support Ticket</h3>
        <label>
          Issue Category
          <select name="issueCategory" defaultValue="BOOKING_ISSUE">
            <option value="BOOKING_ISSUE">Booking Issue</option>
            <option value="NO_SHOW_DISPUTE">No-Show / Completion Dispute</option>
            <option value="ACCOUNT_HELP">Account / Verification Help</option>
          </select>
        </label>
        <label>
          Summary
          <textarea name="summary" rows={3} required />
        </label>
        <button className="bk-btn bk-btn--primary" type="submit">
          Submit Ticket
        </button>
      </form>

      <div className="bk-admin-card">
        <h3 style={{ marginTop: 0 }}>Provider Support Tickets ({tickets.length})</h3>
        <table className="bk-table">
          <thead>
            <tr>
              <th>Ref</th>
              <th>Category</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id}>
                <td data-label="Ref">{t.ticket_ref}</td>
                <td data-label="Category">{t.issue_category}</td>
                <td data-label="Status">{t.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
