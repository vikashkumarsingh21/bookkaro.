'use client';

import { useCallback, useEffect, useState } from 'react';
import { ReportDownload } from '../ReportDownload';
import { useAdminApi } from '../admin/useAdminApi';
import type { BookingRow } from '../BookingList';

export function ProviderOverviewTab({
  providerId,
  branchId,
  isProviderOwner,
}: {
  providerId: string;
  branchId: string | null;
  isProviderOwner: boolean;
}) {
  const { request } = useAdminApi();
  const [counts, setCounts] = useState({ requested: 0, confirmed: 0, completed: 0, unread: 0 });
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const params = new URLSearchParams({ providerId });
    if (branchId) params.set('branchId', branchId);
    const [bookRes, unreadRes] = await Promise.all([
      request<{ bookings: BookingRow[] }>(`/bookings?${params}`),
      request<{ unreadCount: number }>('/notifications/unread-count'),
    ]);
    if (!bookRes.ok) {
      setNotice(bookRes.error.message);
      return;
    }
    const rows = bookRes.data.bookings;
    setCounts({
      requested: rows.filter((r) => r.state === 'REQUESTED').length,
      confirmed: rows.filter((r) => r.state === 'CONFIRMED').length,
      completed: rows.filter((r) => r.state === 'COMPLETED').length,
      unread: unreadRes.ok ? unreadRes.data.unreadCount : 0,
    });
  }, [branchId, providerId, request]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-labelledby="provider-overview-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="provider-overview-heading" style={{ margin: 0 }}>
        Branch Overview
      </h2>
      {notice && <p role="alert">{notice}</p>}

      <div className="bk-admin-kpi-grid">
        <div className="bk-admin-card">
          <p className="bk-muted" style={{ margin: 0 }}>Pending Requests</p>
          <strong style={{ fontSize: '1.5rem', fontVariantNumeric: 'tabular-nums' }}>{counts.requested}</strong>
        </div>
        <div className="bk-admin-card">
          <p className="bk-muted" style={{ margin: 0 }}>Confirmed</p>
          <strong style={{ fontSize: '1.5rem', fontVariantNumeric: 'tabular-nums' }}>{counts.confirmed}</strong>
        </div>
        <div className="bk-admin-card">
          <p className="bk-muted" style={{ margin: 0 }}>Completed</p>
          <strong style={{ fontSize: '1.5rem', fontVariantNumeric: 'tabular-nums' }}>{counts.completed}</strong>
        </div>
        <div className="bk-admin-card">
          <p className="bk-muted" style={{ margin: 0 }}>Unread Alerts</p>
          <strong style={{ fontSize: '1.5rem', fontVariantNumeric: 'tabular-nums' }}>{counts.unread}</strong>
        </div>
      </div>

      <div className="bk-admin-card">
        <ReportDownload
          providerId={providerId}
          branchId={branchId}
          kinds={
            isProviderOwner && !branchId
              ? ['BOOKING_OPERATIONS', 'FINANCE_SUMMARY']
              : ['BOOKING_OPERATIONS']
          }
        />
      </div>
    </section>
  );
}
