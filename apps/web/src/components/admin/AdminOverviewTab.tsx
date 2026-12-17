'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ExportReportKind } from '@bookkaro/contracts';
import { ReportDownload } from '../ReportDownload';
import { useAdminApi } from './useAdminApi';

interface MetricsData {
  totalRequests: number;
  acceptedEver: number;
  completedCount: number;
  cancelledCount: number;
  noShowCount: number;
}

const LAUNCH_CATEGORIES = [
  { code: 'HOTEL_STAY', label: 'Hotels' },
  { code: 'RESTAURANT_TABLE', label: 'Restaurants' },
  { code: 'SALON_APPOINTMENT', label: 'Salon & Spa' },
] as const;

export function AdminOverviewTab({ platformRoles }: { platformRoles: string[] }) {
  const { request } = useAdminApi();
  const [overall, setOverall] = useState<MetricsData | null>(null);
  const [byCategory, setByCategory] = useState<Record<string, MetricsData>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const [allRes, ...catResults] = await Promise.all([
      request<MetricsData>('/ops/analytics/metrics'),
      ...LAUNCH_CATEGORIES.map((c) =>
        request<MetricsData>(`/ops/analytics/metrics?categoryCode=${c.code}`),
      ),
    ]);
    if (!allRes.ok) {
      setError(allRes.error.message);
      setLoading(false);
      return;
    }
    setOverall(allRes.data);
    const nextMap: Record<string, MetricsData> = {};
    LAUNCH_CATEGORIES.forEach((cat, idx) => {
      const res = catResults[idx];
      if (res?.ok) nextMap[cat.code] = res.data;
    });
    setByCategory(nextMap);
    setLoading(false);
  }, [request]);

  useEffect(() => {
    void load();
  }, [load]);

  const kinds: ExportReportKind[] = ['BOOKING_OPERATIONS'];
  if (platformRoles.some((r) => ['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(r))) {
    kinds.push('FINANCE_SUMMARY');
  }
  if (platformRoles.some((r) => ['SALES_ONBOARDING', 'SUPER_ADMIN'].includes(r))) {
    kinds.push('CRM_LEADS');
  }
  if (
    platformRoles.some((r) =>
      ['SUPPORT_AGENT', 'VERIFICATION_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'].includes(r),
    )
  ) {
    kinds.push('AUDIT_LOG');
  }

  return (
    <section aria-labelledby="admin-overview-heading">
      <div className="bk-admin-row-actions" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
        <h2 id="admin-overview-heading" style={{ margin: 0 }}>
          Operational Overview
        </h2>
        <button type="button" className="bk-btn bk-btn--secondary" onClick={() => void load()}>
          Refresh KPIs
        </button>
      </div>

      {error && <p role="alert">{error}</p>}
      {loading && <p>Loading live metrics…</p>}

      {overall && (
        <div className="bk-admin-kpi-grid" style={{ marginBottom: '1rem' }}>
          <div className="bk-admin-card">
            <p className="bk-muted" style={{ margin: 0 }}>Total Requests</p>
            <strong style={{ fontSize: '1.5rem' }}>{overall.totalRequests}</strong>
          </div>
          <div className="bk-admin-card">
            <p className="bk-muted" style={{ margin: 0 }}>Accepted Ever</p>
            <strong style={{ fontSize: '1.5rem' }}>{overall.acceptedEver}</strong>
          </div>
          <div className="bk-admin-card">
            <p className="bk-muted" style={{ margin: 0 }}>Completed</p>
            <strong style={{ fontSize: '1.5rem' }}>{overall.completedCount}</strong>
          </div>
          <div className="bk-admin-card">
            <p className="bk-muted" style={{ margin: 0 }}>Cancelled</p>
            <strong style={{ fontSize: '1.5rem' }}>{overall.cancelledCount}</strong>
          </div>
          <div className="bk-admin-card">
            <p className="bk-muted" style={{ margin: 0 }}>No-Shows</p>
            <strong style={{ fontSize: '1.5rem' }}>{overall.noShowCount}</strong>
          </div>
        </div>
      )}

      <div className="bk-admin-card" style={{ marginBottom: '1rem' }}>
        <h3 style={{ marginTop: 0 }}>Category Breakdown (Distinct Launch Measures)</h3>
        <table className="bk-table">
          <thead>
            <tr>
              <th>Category</th>
              <th>Requests</th>
              <th>Accepted</th>
              <th>Completed</th>
              <th>Cancelled</th>
              <th>No-Show</th>
            </tr>
          </thead>
          <tbody>
            {LAUNCH_CATEGORIES.map((cat) => {
              const row = byCategory[cat.code];
              return (
                <tr key={cat.code}>
                  <td data-label="Category">{cat.label}</td>
                  <td data-label="Requests">{row ? row.totalRequests : '—'}</td>
                  <td data-label="Accepted">{row ? row.acceptedEver : '—'}</td>
                  <td data-label="Completed">{row ? row.completedCount : '—'}</td>
                  <td data-label="Cancelled">{row ? row.cancelledCount : '—'}</td>
                  <td data-label="No-Show">{row ? row.noShowCount : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="bk-admin-card">
        <ReportDownload kinds={kinds} />
      </div>
    </section>
  );
}
