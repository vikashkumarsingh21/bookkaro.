'use client';

import { useCallback, useEffect, useState } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from './useAdminApi';

interface GlobalBookingRow {
  id: string;
  booking_ref: string;
  provider_name: string;
  branch_name: string;
  category_code: string;
  state: string;
  starts_at: string;
  response_deadline: string;
  timezone_snapshot: string;
  created_at: string;
}

const BOOKING_STATES = [
  'REQUESTED',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
  'NO_SHOW',
] as const;

export function AdminBookingsTab() {
  const { request } = useAdminApi();
  const [bookings, setBookings] = useState<GlobalBookingRow[]>([]);
  const [stateFilter, setStateFilter] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const query = stateFilter ? `?state=${encodeURIComponent(stateFilter)}` : '';
    const res = await request<{ bookings: GlobalBookingRow[] }>(`/ops/bookings${query}`);
    if (res.ok) setBookings(res.data.bookings);
    else setNotice(res.error.message);
  }, [request, stateFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function agingLabel(row: GlobalBookingRow): string {
    if (row.state !== 'REQUESTED') return '—';
    const remainingMin = Math.round(
      (new Date(row.response_deadline).getTime() - Date.now()) / 60000,
    );
    if (remainingMin <= 0) return `Overdue (${String(Math.abs(remainingMin))}m)`;
    return `${String(remainingMin)}m left`;
  }

  return (
    <section aria-labelledby="admin-bookings-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="admin-bookings-heading" style={{ margin: 0 }}>
        Booking Oversight &amp; Response Aging
      </h2>

      {notice && <p role="alert">{notice}</p>}

      <div className="bk-admin-card">
        <div className="bk-admin-row-actions" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
          <label>
            State Filter{' '}
            <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} style={{ minHeight: '44px' }}>
              <option value="">All states</option>
              {BOOKING_STATES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <button type="button" className="bk-btn bk-btn--secondary" onClick={() => void load()}>
            Refresh
          </button>
        </div>

        <table className="bk-table">
          <thead>
            <tr>
              <th>Ref</th>
              <th>Provider / Branch</th>
              <th>Category</th>
              <th>State</th>
              <th>Starts (UTC)</th>
              <th>Aging</th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => (
              <tr key={b.id}>
                <td data-label="Ref">{b.booking_ref}</td>
                <td data-label="Provider / Branch">
                  {b.provider_name} · {b.branch_name}
                </td>
                <td data-label="Category">{b.category_code}</td>
                <td data-label="State">
                  <StatusBadge
                    tone={
                      b.state === 'CONFIRMED' || b.state === 'COMPLETED'
                        ? 'confirmed'
                        : b.state === 'REQUESTED'
                          ? 'requested'
                          : 'error'
                    }
                    label={b.state}
                  />
                </td>
                <td data-label="Starts (UTC)">{new Date(b.starts_at).toISOString()}</td>
                <td data-label="Aging">{agingLabel(b)}</td>
              </tr>
            ))}
            {bookings.length === 0 && (
              <tr>
                <td colSpan={6}>No bookings found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
