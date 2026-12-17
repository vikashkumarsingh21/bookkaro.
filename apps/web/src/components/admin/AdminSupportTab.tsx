'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from './useAdminApi';

interface TicketRow {
  id: string;
  ticket_ref: string;
  booking_id: string | null;
  provider_id: string | null;
  issue_category: string;
  status: string;
  resolution_code: string | null;
  version: number;
}

interface TicketMessageRow {
  id: string;
  author_role: string;
  visibility: string;
  body: string;
  created_at: string;
}

export function AdminSupportTab() {
  const { request } = useAdminApi();
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [selected, setSelected] = useState<TicketRow | null>(null);
  const [messages, setMessages] = useState<TicketMessageRow[]>([]);
  const [replyBody, setReplyBody] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await request<{ tickets: TicketRow[] }>('/ops/tickets');
    if (res.ok) setTickets(res.data.tickets);
    else setNotice(res.error.message);
  }, [request]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openMessages(ticket: TicketRow) {
    setSelected(ticket);
    setNotice('');
    const res = await request<{ messages: TicketMessageRow[] }>(`/tickets/${ticket.id}/messages`);
    if (res.ok) setMessages(res.data.messages);
    else setNotice(res.error.message);
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    if (!selected || !replyBody.trim()) return;
    setNotice('');
    const res = await request(`/tickets/${selected.id}/messages`, {
      method: 'POST',
      body: { body: replyBody.trim(), visibility: 'INTERNAL_ONLY' },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setReplyBody('');
    await openMessages(selected);
  }

  async function resolveTicket(ticket: TicketRow) {
    if (!resolutionNotes.trim()) {
      setNotice('Enter resolution notes before closing a ticket.');
      return;
    }
    setNotice('');
    const res = await request(`/tickets/${ticket.id}/resolve`, {
      method: 'POST',
      body: {
        expectedVersion: ticket.version,
        resolutionCode: 'RESOLVED_BY_SUPPORT',
        notes: resolutionNotes.trim(),
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setResolutionNotes('');
    setNotice(`Ticket ${ticket.ticket_ref} resolved.`);
    await load();
  }

  async function requestAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setNotice('');
    const amountRupees = Number(form.get('amountRupees') ?? 0);
    const res = await request('/finance/adjustments/request', {
      method: 'POST',
      idempotencyKey: `adj-${String(Date.now())}`,
      body: {
        providerId: String(form.get('providerId') ?? ''),
        ticketId: String(form.get('ticketId') ?? '') || undefined,
        kind: String(form.get('kind') ?? 'CREDIT'),
        amountMinor: Math.round(amountRupees * 100),
        reason: String(form.get('reason') ?? ''),
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    event.currentTarget.reset();
    setNotice('Billing adjustment request submitted for Finance approval.');
  }

  return (
    <section aria-labelledby="admin-support-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="admin-support-heading" style={{ margin: 0 }}>
        Support &amp; Disputes
      </h2>

      {notice && <p role="status">{notice}</p>}

      <div className="bk-admin-card" style={{ display: 'grid', gap: '0.75rem' }}>
        <label style={{ display: 'block', fontWeight: 600 }}>
          Resolution Notes (required to resolve)
          <input
            value={resolutionNotes}
            onChange={(e) => setResolutionNotes(e.target.value)}
            placeholder="Resolution summary"
            style={{ display: 'block', width: '100%', minHeight: '44px', marginTop: '0.3rem', padding: '0.5rem' }}
          />
        </label>

        <table className="bk-table">
          <thead>
            <tr>
              <th>Ref</th>
              <th>Category</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id}>
                <td data-label="Ref">{t.ticket_ref}</td>
                <td data-label="Category">{t.issue_category}</td>
                <td data-label="Status">
                  <StatusBadge
                    tone={t.status === 'RESOLVED' || t.status === 'CLOSED' ? 'confirmed' : 'requested'}
                    label={t.status}
                  />
                </td>
                <td data-label="Actions">
                  <div className="bk-admin-row-actions">
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void openMessages(t)}
                    >
                      Messages
                    </button>
                    {t.status !== 'RESOLVED' && t.status !== 'CLOSED' && (
                      <button
                        type="button"
                        className="bk-btn bk-btn--primary"
                        onClick={() => void resolveTicket(t)}
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {tickets.length === 0 && (
              <tr>
                <td colSpan={4}>No support tickets found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="bk-admin-card" style={{ display: 'grid', gap: '0.75rem' }}>
          <h3 style={{ margin: 0 }}>Messages for {selected.ticket_ref}</h3>
          {messages.map((m) => (
            <div key={m.id} style={{ padding: '0.5rem', background: 'var(--bk-surface-muted)', borderRadius: '0.35rem' }}>
              <small>
                {m.author_role} · {m.visibility}
              </small>
              <p style={{ margin: '0.25rem 0 0' }}>{m.body}</p>
            </div>
          ))}
          <form className="bk-live-form" onSubmit={(e) => void sendMessage(e)}>
            <label>
              Internal Support Note
              <input value={replyBody} onChange={(e) => setReplyBody(e.target.value)} required />
            </label>
            <button className="bk-btn bk-btn--primary" type="submit">
              Post Note
            </button>
          </form>
        </div>
      )}

      <form className="bk-live-form" onSubmit={(e) => void requestAdjustment(e)}>
        <h3 style={{ margin: 0 }}>Request Billing Adjustment (Finance Approval Required)</h3>
        <label>
          Provider ID
          <input name="providerId" required />
        </label>
        <label>
          Ticket ID (optional)
          <input name="ticketId" defaultValue={selected?.id ?? ''} />
        </label>
        <label>
          Kind
          <select name="kind" defaultValue="CREDIT">
            <option value="CREDIT">Credit</option>
            <option value="DEBIT">Debit</option>
          </select>
        </label>
        <label>
          Amount (INR)
          <input name="amountRupees" type="number" min="1" step="1" required />
        </label>
        <label>
          Reason
          <input name="reason" required />
        </label>
        <button className="bk-btn bk-btn--secondary" type="submit">
          Submit Adjustment Request
        </button>
      </form>
    </section>
  );
}
