'use client';

import { useCallback, useEffect, useState } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from './useAdminApi';

interface ProviderRow {
  id: string;
  provider_ref: string;
  legal_name: string;
  status: string;
  verification_status: string;
  version: number;
}

interface OffboardingRow {
  id: string;
  provider_id: string;
  status: string;
  reason: string;
  version: number;
}

export function AdminProvidersTrustTab() {
  const { request } = useAdminApi();
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [offboardings, setOffboardings] = useState<OffboardingRow[]>([]);
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const query = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
    const [provRes, offRes] = await Promise.all([
      request<{ providers: ProviderRow[] }>(`/ops/providers${query}`),
      request<{ cases: OffboardingRow[] }>('/ops/offboarding'),
    ]);
    if (provRes.ok) setProviders(provRes.data.providers);
    else setNotice(provRes.error.message);
    if (offRes.ok) setOffboardings(offRes.data.cases);
  }, [request, search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runProviderAction(
    provider: ProviderRow,
    action: 'suspend' | 'reinstate' | 'publish' | 'unpublish' | 'offboarding/initiate',
  ) {
    if (
      (action === 'suspend' || action === 'reinstate' || action === 'offboarding/initiate') &&
      !reason.trim()
    ) {
      setNotice('Enter an audited reason before executing this trust/offboarding action.');
      return;
    }
    setNotice('');
    const body =
      action === 'publish' || action === 'unpublish'
        ? { expectedVersion: provider.version }
        : { expectedVersion: provider.version, reason: reason.trim() };

    const res = await request(`/providers/${provider.id}/${action}`, {
      method: 'POST',
      idempotencyKey: `admin-${action}-${provider.id}-${String(provider.version)}`,
      body,
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice(`Action "${action}" succeeded for ${provider.legal_name}.`);
    await load();
  }

  async function finalizeOffboarding(item: OffboardingRow) {
    setNotice('');
    const res = await request(`/ops/offboarding/${item.id}/finalize`, {
      method: 'POST',
      body: { expectedVersion: item.version, resolutionSummary: reason.trim() || 'Resolved by admin' },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice(`Offboarding ${item.id} finalized.`);
    await load();
  }

  return (
    <section aria-labelledby="admin-trust-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="admin-trust-heading" style={{ margin: 0 }}>
        Providers, Publication &amp; Trust
      </h2>

      {notice && <p role="status">{notice}</p>}

      <div className="bk-admin-card" style={{ display: 'grid', gap: '0.75rem' }}>
        <div className="bk-admin-row-actions">
          <input
            aria-label="Search providers"
            placeholder="Search legal name or ref…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ minHeight: '44px', padding: '0.5rem', flex: '1 1 14rem' }}
          />
          <button type="button" className="bk-btn bk-btn--secondary" onClick={() => void load()}>
            Search
          </button>
        </div>

        <label style={{ display: 'block', fontWeight: 600 }}>
          Action Reason (required for Suspend, Reinstate, Offboarding)
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Audited reason for trust or offboarding action"
            style={{ display: 'block', width: '100%', minHeight: '44px', marginTop: '0.3rem', padding: '0.5rem' }}
          />
        </label>

        <table className="bk-table">
          <thead>
            <tr>
              <th>Ref</th>
              <th>Legal Name</th>
              <th>Status</th>
              <th>Verification</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {providers.map((p) => (
              <tr key={p.id}>
                <td data-label="Ref">{p.provider_ref}</td>
                <td data-label="Legal Name">{p.legal_name}</td>
                <td data-label="Status">
                  <StatusBadge
                    tone={
                      p.status === 'PUBLISHED'
                        ? 'confirmed'
                        : p.status === 'SUSPENDED'
                          ? 'error'
                          : 'requested'
                    }
                    label={p.status}
                  />
                </td>
                <td data-label="Verification">{p.verification_status}</td>
                <td data-label="Actions">
                  <div className="bk-admin-row-actions">
                    {p.status !== 'PUBLISHED' ? (
                      <button
                        type="button"
                        className="bk-btn bk-btn--primary"
                        onClick={() => void runProviderAction(p, 'publish')}
                      >
                        Publish
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="bk-btn bk-btn--secondary"
                        onClick={() => void runProviderAction(p, 'unpublish')}
                      >
                        Unpublish
                      </button>
                    )}
                    {p.status !== 'SUSPENDED' ? (
                      <button
                        type="button"
                        className="bk-btn bk-btn--secondary"
                        onClick={() => void runProviderAction(p, 'suspend')}
                      >
                        Suspend
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="bk-btn bk-btn--primary"
                        onClick={() => void runProviderAction(p, 'reinstate')}
                      >
                        Reinstate
                      </button>
                    )}
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void runProviderAction(p, 'offboarding/initiate')}
                    >
                      Offboard
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {providers.length === 0 && (
              <tr>
                <td colSpan={5}>No providers matched.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="bk-admin-card">
        <h3 style={{ marginTop: 0 }}>Offboarding Cases</h3>
        <table className="bk-table">
          <thead>
            <tr>
              <th>Provider ID</th>
              <th>Status</th>
              <th>Reason</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {offboardings.map((item) => (
              <tr key={item.id}>
                <td data-label="Provider ID">{item.provider_id}</td>
                <td data-label="Status">{item.status}</td>
                <td data-label="Reason">{item.reason}</td>
                <td data-label="Action">
                  {item.status !== 'FINALIZED' && (
                    <button
                      type="button"
                      className="bk-btn bk-btn--primary"
                      onClick={() => void finalizeOffboarding(item)}
                    >
                      Finalize
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {offboardings.length === 0 && (
              <tr>
                <td colSpan={4}>No offboarding cases.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
