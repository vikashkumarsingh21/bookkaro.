'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatInrFromPaise } from '@bookkaro/contracts';
import { StatusBadge } from '@bookkaro/ui';
import type { BookingRow } from '../BookingList';
import { useAdminApi } from '../admin/useAdminApi';

interface AmendmentRow {
  id: string;
  booking_id: string;
  status: string;
  base_booking_version: number;
  customer_approved_at: string | null;
  provider_approved_at: string | null;
}

export function ProviderQueueTab({
  providerId,
  branchId,
  canDecide,
}: {
  providerId: string;
  branchId: string | null;
  canDecide: boolean;
}) {
  const { request } = useAdminApi();
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [reason, setReason] = useState('');
  const [finalRupees, setFinalRupees] = useState('');
  const [amendments, setAmendments] = useState<Record<string, AmendmentRow[]>>({});
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const params = new URLSearchParams({ providerId });
    if (branchId) params.set('branchId', branchId);
    const res = await request<{ bookings: BookingRow[] }>(`/bookings?${params}`);
    if (res.ok) setBookings(res.data.bookings);
    else setNotice(res.error.message);
  }, [branchId, providerId, request]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(row: BookingRow, action: 'accept' | 'decline') {
    if (action === 'decline' && !reason.trim()) {
      setNotice('Enter a customer-safe decline reason first.');
      return;
    }
    setNotice('');
    const res = await request(`/bookings/${row.id}/${action}`, {
      method: 'POST',
      idempotencyKey: `prov-${action}-${row.id}-${String(row.version)}`,
      body:
        action === 'accept'
          ? { expectedVersion: row.version }
          : { expectedVersion: row.version, reason: reason.trim() },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setReason('');
    setNotice(`Booking ${row.booking_ref} ${action}ed.`);
    await load();
  }

  async function cancelOrNoShow(row: BookingRow, action: 'cancel' | 'no-show') {
    if (!reason.trim()) {
      setNotice(`Enter a reason before marking ${action}.`);
      return;
    }
    setNotice('');
    const res = await request(`/bookings/${row.id}/${action}`, {
      method: 'POST',
      idempotencyKey: `prov-${action}-${row.id}-${String(row.version)}`,
      body: { expectedVersion: row.version, reason: reason.trim() },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setReason('');
    setNotice(`Booking ${row.booking_ref} updated (${action}).`);
    await load();
  }

  async function recordFulfilmentAndComplete(row: BookingRow) {
    setNotice('');
    const eventType =
      row.category_code === 'HOTEL_STAY'
        ? 'CHECKED_OUT'
        : row.category_code === 'RESTAURANT_TABLE'
          ? 'VISIT_COMPLETED'
          : 'SERVICE_COMPLETED';

    const fulf = await request(`/bookings/${row.id}/fulfilment`, {
      method: 'POST',
      idempotencyKey: `prov-fulf-${row.id}-${String(row.version)}`,
      body: { eventType, note: 'Recorded via Provider Portal' },
    });
    if (!fulf.ok) {
      setNotice(fulf.error.message);
      return;
    }

    const billMinor = finalRupees.trim()
      ? Math.round(Number(finalRupees) * 100)
      : (row.price_snapshot?.amountMinor ?? 0);

    const billRes = await request<{ bookingVersion?: number }>(`/bookings/${row.id}/final-bill`, {
      method: 'POST',
      idempotencyKey: `prov-bill-${row.id}-${String(row.version)}`,
      body: {
        expectedVersion: row.version,
        finalAmountMinor: billMinor,
        reason: 'Final bill recorded at completion',
      },
    });
    if (!billRes.ok) {
      setNotice(billRes.error.message);
      return;
    }

    const nextVersion = billRes.data.bookingVersion ?? row.version + 1;
    const comp = await request(`/bookings/${row.id}/complete`, {
      method: 'POST',
      idempotencyKey: `prov-comp-${row.id}-${String(nextVersion)}`,
      body: {
        expectedVersion: nextVersion,
        evidenceNote: 'Service delivered and completed',
      },
    });
    if (!comp.ok) {
      setNotice(comp.error.message);
      return;
    }
    setNotice(`Booking ${row.booking_ref} completed.`);
    await load();
  }

  async function loadAmendments(row: BookingRow) {
    const res = await request<{ amendments: AmendmentRow[] }>(`/bookings/${row.id}/amendments`);
    if (res.ok) setAmendments((prev) => ({ ...prev, [row.id]: res.data.amendments }));
    else setNotice(res.error.message);
  }

  async function approveOrApplyAmendment(row: BookingRow, amend: AmendmentRow, apply: boolean) {
    setNotice('');
    const path = apply
      ? `/bookings/${row.id}/reschedule`
      : `/bookings/${row.id}/amendments/${amend.id}/approve`;
    const body = apply
      ? { expectedVersion: row.version, amendmentId: amend.id }
      : { expectedAmendmentVersion: 1 };
    const res = await request(path, {
      method: 'POST',
      idempotencyKey: `prov-${apply ? 'apply' : 'app'}-${amend.id}`,
      body,
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice(apply ? 'Reschedule applied atomically.' : 'Amendment approved.');
    await load();
  }

  return (
    <section aria-labelledby="provider-queue-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="provider-queue-heading" style={{ margin: 0 }}>
        Bookings Queue
      </h2>

      <div className="bk-admin-card" style={{ display: 'grid', gap: '0.75rem' }}>
        <label style={{ display: 'block', fontWeight: 600 }}>
          Action Reason (required for Decline / Cancel / No-Show)
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason visible to customer / audit"
            style={{ display: 'block', width: '100%', minHeight: '44px', marginTop: '0.3rem', padding: '0.5rem' }}
          />
        </label>
        <label style={{ display: 'block', fontWeight: 600 }}>
          Final Bill Amount (INR, optional override before Complete)
          <input
            type="number"
            min="0"
            value={finalRupees}
            onChange={(e) => setFinalRupees(e.target.value)}
            placeholder="Leave blank to use reviewed quote"
            style={{ display: 'block', width: '100%', minHeight: '44px', marginTop: '0.3rem', padding: '0.5rem' }}
          />
        </label>
      </div>

      {notice && <p role="status">{notice}</p>}

      {bookings.map((row) => {
        const format = new Intl.DateTimeFormat('en-IN', {
          timeZone: row.timezone_snapshot,
          dateStyle: 'medium',
          timeStyle: 'short',
        });
        const rowAmends = amendments[row.id] ?? [];
        return (
          <article key={row.id} className="bk-admin-card" style={{ display: 'grid', gap: '0.6rem' }}>
            <div className="bk-admin-row-actions" style={{ justifyContent: 'space-between' }}>
              <strong>{row.booking_ref}</strong>
              <StatusBadge
                tone={
                  row.state === 'CONFIRMED' || row.state === 'COMPLETED'
                    ? 'confirmed'
                    : row.state === 'REQUESTED'
                      ? 'requested'
                      : 'error'
                }
                label={row.state}
              />
            </div>
            <p style={{ margin: 0 }}>
              {row.category_code.replaceAll('_', ' ')} · {format.format(new Date(row.starts_at))} →{' '}
              {format.format(new Date(row.ends_at))} ({row.timezone_snapshot})
            </p>
            {typeof row.price_snapshot?.amountMinor === 'number' && (
              <p style={{ margin: 0, fontVariantNumeric: 'tabular-nums' }}>
                {formatInrFromPaise(row.price_snapshot.amountMinor)} · Pay at venue
              </p>
            )}

            {canDecide && (
              <div className="bk-admin-row-actions">
                {row.state === 'REQUESTED' && (
                  <>
                    <button
                      type="button"
                      className="bk-btn bk-btn--primary"
                      onClick={() => void decide(row, 'accept')}
                    >
                      Accept &amp; Allocate
                    </button>
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void decide(row, 'decline')}
                    >
                      Decline
                    </button>
                  </>
                )}
                {row.state === 'CONFIRMED' && (
                  <>
                    <button
                      type="button"
                      className="bk-btn bk-btn--primary"
                      onClick={() => void recordFulfilmentAndComplete(row)}
                    >
                      Record Fulfilment &amp; Complete
                    </button>
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void cancelOrNoShow(row, 'no-show')}
                    >
                      Mark No-Show
                    </button>
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void cancelOrNoShow(row, 'cancel')}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void loadAmendments(row)}
                    >
                      Amendments
                    </button>
                  </>
                )}
              </div>
            )}

            {rowAmends.length > 0 && (
              <div style={{ padding: '0.5rem', background: 'var(--bk-surface-muted)', borderRadius: '0.35rem' }}>
                {rowAmends.map((a) => (
                  <div key={a.id} className="bk-admin-row-actions" style={{ justifyContent: 'space-between' }}>
                    <span>Amendment {a.status}</span>
                    <div className="bk-admin-row-actions">
                      {!a.provider_approved_at && (
                        <button
                          type="button"
                          className="bk-btn bk-btn--secondary"
                          onClick={() => void approveOrApplyAmendment(row, a, false)}
                        >
                          Approve
                        </button>
                      )}
                      {a.customer_approved_at && a.provider_approved_at && a.status !== 'APPLIED' && (
                        <button
                          type="button"
                          className="bk-btn bk-btn--primary"
                          onClick={() => void approveOrApplyAmendment(row, a, true)}
                        >
                          Apply Reschedule
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </article>
        );
      })}
      {bookings.length === 0 && <p>No bookings in this branch queue.</p>}
    </section>
  );
}
