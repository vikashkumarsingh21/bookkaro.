'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAdminApi } from './admin/useAdminApi';
import type { BookingRow } from './BookingList';

interface AmendmentItem {
  id: string;
  status: string;
  customer_approved_at: string | null;
}

export function CustomerBookingActions({ row }: { row: BookingRow }) {
  const router = useRouter();
  const { request } = useAdminApi();
  const [panel, setPanel] = useState<'none' | 'cancel' | 'amend' | 'review' | 'ticket'>('none');
  const [reason, setReason] = useState('');
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [ticketCategory, setTicketCategory] = useState('BOOKING_ISSUE');
  const [ticketSummary, setTicketSummary] = useState('');
  const [amendments, setAmendments] = useState<AmendmentItem[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function submitCancel(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return;
    setBusy(true);
    setNotice('');
    const res = await request(`/bookings/${row.id}/cancel`, {
      method: 'POST',
      idempotencyKey: `cust-cancel-${row.id}-${String(row.version)}`,
      body: { expectedVersion: row.version, reason: reason.trim() },
    });
    setBusy(false);
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setPanel('none');
    setNotice('Booking cancelled.');
    router.refresh();
  }

  async function openAmendments() {
    setPanel(panel === 'amend' ? 'none' : 'amend');
    setNotice('');
    const res = await request<{ amendments: AmendmentItem[] }>(`/bookings/${row.id}/amendments`);
    if (res.ok) setAmendments(res.data.amendments);
    else setNotice(res.error.message);
  }

  async function approveAmendment(amendmentId: string) {
    setBusy(true);
    setNotice('');
    const res = await request(`/bookings/${row.id}/amendments/${amendmentId}/approve`, {
      method: 'POST',
      idempotencyKey: `cust-amend-approve-${amendmentId}`,
      body: { expectedAmendmentVersion: 1 },
    });
    setBusy(false);
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Amendment approved. Waiting for provider reschedule confirmation.');
    router.refresh();
  }

  async function submitReview(e: FormEvent) {
    e.preventDefault();
    if (row.state !== 'COMPLETED') return;
    setBusy(true);
    setNotice('');
    const res = await request(`/bookings/${row.id}/reviews`, {
      method: 'POST',
      idempotencyKey: `cust-review-${row.id}`,
      body: { rating, text: reviewText.trim() },
    });
    setBusy(false);
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setPanel('none');
    setNotice('Verified review published.');
    router.refresh();
  }

  async function submitTicket(e: FormEvent) {
    e.preventDefault();
    if (!ticketSummary.trim()) return;
    setBusy(true);
    setNotice('');
    const res = await request('/tickets', {
      method: 'POST',
      idempotencyKey: `cust-tkt-${row.id}-${String(Date.now())}`,
      body: {
        bookingId: row.id,
        issueCategory: ticketCategory,
        summary: ticketSummary.trim(),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setPanel('none');
    setTicketSummary('');
    setNotice('Support ticket opened.');
  }

  return (
    <div style={{ display: 'grid', gap: '0.65rem', marginTop: '0.5rem' }}>
      <div className="bk-admin-row-actions">
        {(row.state === 'REQUESTED' || row.state === 'CONFIRMED') && (
          <button
            type="button"
            className="bk-btn bk-btn--secondary"
            onClick={() => setPanel(panel === 'cancel' ? 'none' : 'cancel')}
          >
            Cancel Booking
          </button>
        )}
        {row.state === 'CONFIRMED' && (
          <button
            type="button"
            className="bk-btn bk-btn--secondary"
            onClick={() => void openAmendments()}
          >
            Approve Amendment
          </button>
        )}
        {row.state === 'COMPLETED' && (
          <button
            type="button"
            className="bk-btn bk-btn--primary"
            onClick={() => setPanel(panel === 'review' ? 'none' : 'review')}
          >
            Write Verified Review
          </button>
        )}
        <button
          type="button"
          className="bk-btn bk-btn--secondary"
          onClick={() => setPanel(panel === 'ticket' ? 'none' : 'ticket')}
        >
          Open Support Ticket
        </button>
      </div>

      {notice && <p role="status">{notice}</p>}

      {panel === 'cancel' && (
        <form className="bk-live-form" onSubmit={(e) => void submitCancel(e)}>
          <label>
            Cancellation reason
            <input value={reason} onChange={(e) => setReason(e.target.value)} required />
          </label>
          <button type="submit" className="bk-btn bk-btn--primary" disabled={busy}>
            Confirm cancellation
          </button>
        </form>
      )}

      {panel === 'amend' && (
        <div className="bk-admin-card">
          {amendments.length === 0 ? (
            <p style={{ margin: 0 }}>No pending amendments for this booking.</p>
          ) : (
            amendments.map((a) => (
              <div key={a.id} className="bk-admin-row-actions" style={{ justifyContent: 'space-between' }}>
                <span>Amendment ({a.status})</span>
                {!a.customer_approved_at && (
                  <button
                    type="button"
                    className="bk-btn bk-btn--primary"
                    disabled={busy}
                    onClick={() => void approveAmendment(a.id)}
                  >
                    Approve Quote &amp; Terms
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {panel === 'review' && row.state === 'COMPLETED' && (
        <form className="bk-live-form" onSubmit={(e) => void submitReview(e)}>
          <label>
            Rating (1 to 5)
            <select value={rating} onChange={(e) => setRating(Number(e.target.value))}>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>{n} / 5</option>
              ))}
            </select>
          </label>
          <label>
            Your review
            <textarea
              rows={3}
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="bk-btn bk-btn--primary" disabled={busy}>
            Publish Verified Review
          </button>
        </form>
      )}

      {panel === 'ticket' && (
        <form className="bk-live-form" onSubmit={(e) => void submitTicket(e)}>
          <label>
            Issue Category
            <select value={ticketCategory} onChange={(e) => setTicketCategory(e.target.value)}>
              <option value="BOOKING_ISSUE">Booking Issue</option>
              <option value="BILLING_DISPUTE">Billing / Charge Question</option>
              <option value="NO_SHOW_CHALLENGE">Challenge No-Show</option>
            </select>
          </label>
          <label>
            Summary
            <textarea
              rows={3}
              value={ticketSummary}
              onChange={(e) => setTicketSummary(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="bk-btn bk-btn--primary" disabled={busy}>
            Submit Support Ticket
          </button>
        </form>
      )}
    </div>
  );
}
