'use client';

import { useCallback, useEffect, useState } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from './useAdminApi';

interface PartnerApplicationRow {
  id: string;
  application_ref: string;
  business_name: string;
  owner_name: string;
  phone: string;
  email: string;
  city: string;
  category: string;
  locality: string;
  full_address: string;
  gst_number: string | null;
  udyam_number: string | null;
  fssai_number: string | null;
  status: string;
  pending_token_expires_at?: string | null;
}

interface ProviderRow {
  id: string;
  provider_ref: string;
  legal_name: string;
  status: string;
  verification_status: string;
  version: number;
}

interface DocumentRow {
  id: string;
  document_type: string;
  mime_type: string;
  upload_status: string;
  review_status: string;
  review_reason: string | null;
  expires_on: string | null;
}

export function AdminVerificationTab() {
  const { request } = useAdminApi();
  const [applications, setApplications] = useState<PartnerApplicationRow[]>([]);
  const [appFilter, setAppFilter] = useState<string>('ALL');
  const [selectedApp, setSelectedApp] = useState<PartnerApplicationRow | null>(null);
  const [rejectModalApp, setRejectModalApp] = useState<PartnerApplicationRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [planMode, setPlanMode] = useState<'SUBSCRIPTION' | 'COMMISSION'>('SUBSCRIPTION');
  const [subTier, setSubTier] = useState<'FREE_TRIAL' | 'BASIC_499' | 'BUSINESS_PRO_999'>('BASIC_499');
  const [commRate, setCommRate] = useState('10');
  const [onboardingFee, setOnboardingFee] = useState('0');
  const [generatedLink, setGeneratedLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');

  const loadProviders = useCallback(async () => {
    const appPath =
      appFilter === 'ALL'
        ? '/admin/partner-applications'
        : `/admin/partner-applications?status=${encodeURIComponent(appFilter)}`;
    const [provRes, appRes] = await Promise.all([
      request<{ providers: ProviderRow[] }>('/ops/providers'),
      request<{ applications: PartnerApplicationRow[] }>(appPath),
    ]);
    if (appRes.ok) setApplications(appRes.data.applications);
    if (!provRes.ok) {
      setNotice(provRes.error.message);
      return;
    }
    const pending = provRes.data.providers.filter(
      (p) => p.verification_status !== 'APPROVED' || p.status === 'VERIFICATION_REVIEW',
    );
    setProviders(pending.length ? pending : resOrFallback(provRes.data.providers));
  }, [appFilter, request]);

  function resOrFallback(list: ProviderRow[]) {
    return list;
  }

  function openApplicationDrawer(app: PartnerApplicationRow) {
    setSelectedApp(app);
    setCommRate(app.category === 'RESTAURANTS' ? '5' : '10');
    setNotice('');
  }

  async function approveApplication(app: PartnerApplicationRow) {
    setNotice('');
    setGeneratedLink(null);
    const onboardingFeeInr = Math.max(0, Number(onboardingFee) || 0);
    const res = await request<{ activationUrl: string; expiresAt: string }>(
      `/admin/partner-applications/${app.id}/approve`,
      {
        method: 'POST',
        body: {
          modelType: planMode,
          subscriptionTier: planMode === 'SUBSCRIPTION' ? subTier : undefined,
          commissionRateBps:
            planMode === 'COMMISSION' ? Math.round(Number(commRate) * 100) : undefined,
          onboardingFeeMinor: Math.round(onboardingFeeInr * 100),
        },
      },
    );
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    const rawUrl = res.data.activationUrl;
    const fullUrl =
      rawUrl.startsWith('http') || typeof window === 'undefined'
        ? rawUrl
        : `${window.location.origin}${rawUrl}`;
    setGeneratedLink({ url: fullUrl, expiresAt: res.data.expiresAt });
    setSelectedApp(null);
    setNotice(`Approved ${app.business_name}. 72-hour activation link generated.`);
    await loadProviders();
  }

  async function resendApplicationLink(app: PartnerApplicationRow) {
    setNotice('');
    const res = await request<{ activationUrl: string; expiresAt: string }>(
      `/admin/partner-applications/${app.id}/resend-activation`,
      { method: 'POST' },
    );
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    const rawUrl = res.data.activationUrl;
    const fullUrl =
      rawUrl.startsWith('http') || typeof window === 'undefined'
        ? rawUrl
        : `${window.location.origin}${rawUrl}`;
    setGeneratedLink({ url: fullUrl, expiresAt: res.data.expiresAt });
    setNotice(`Fresh 72-hour activation link generated for ${app.business_name}.`);
    await loadProviders();
  }

  async function confirmRejectApplication() {
    if (!rejectModalApp) return;
    if (!rejectReason.trim()) {
      setNotice('Rejection reason is required.');
      return;
    }
    setNotice('');
    const res = await request(`/admin/partner-applications/${rejectModalApp.id}/reject`, {
      method: 'POST',
      body: { reason: rejectReason.trim() },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setRejectReason('');
    setRejectModalApp(null);
    setSelectedApp(null);
    setNotice(`Application ${rejectModalApp.application_ref} rejected.`);
    await loadProviders();
  }

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

  async function inspectDocs(providerId: string) {
    setSelectedId(providerId);
    setNotice('');
    const res = await request<{ documents: DocumentRow[] }>(
      `/ops/providers/${providerId}/documents`,
    );
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setDocs(res.data.documents);
  }

  async function openSignedDoc(providerId: string, docId: string) {
    setNotice('');
    const res = await request<{ signedUrl: string; expiresInSeconds: number }>(
      `/providers/${providerId}/documents/${docId}/download`,
    );
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    window.open(res.data.signedUrl, '_blank', 'noopener,noreferrer');
    setNotice(`Opened 5-minute signed URL (${String(res.data.expiresInSeconds)}s TTL).`);
  }

  async function decide(
    provider: ProviderRow,
    decision: 'APPROVED' | 'REJECTED' | 'CHANGES_REQUESTED',
  ) {
    if (!reason.trim()) {
      setNotice('Enter a verification decision reason first.');
      return;
    }
    setNotice('');
    const res = await request(`/providers/${provider.id}/verification/decisions`, {
      method: 'POST',
      body: {
        decision,
        reason: reason.trim(),
        expectedVersion: provider.version,
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setReason('');
    setNotice(`Verification decision ${decision} recorded for ${provider.legal_name}.`);
    await loadProviders();
  }

  return (
    <section aria-labelledby="admin-verification-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="admin-verification-heading" style={{ margin: 0 }}>
        Verification Desk (aal2 MFA Protected)
      </h2>

      {notice && <p role="status">{notice}</p>}

      {generatedLink && (
        <div
          className="bk-admin-card"
          style={{ borderColor: 'var(--bk-primary)', background: 'var(--bk-sage)', display: 'grid', gap: '0.5rem' }}
        >
          <strong>72-Hour Partner Activation Link Ready</strong>
          <span style={{ fontSize: '0.85rem', color: 'var(--bk-text-secondary)' }}>
            Expires: {new Date(generatedLink.expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
          </span>
          <div className="bk-admin-row-actions">
            <input
              readOnly
              value={generatedLink.url}
              aria-label="Generated activation link"
              style={{ flex: '1 1 18rem', minHeight: '44px', padding: '0.5rem' }}
            />
            <button
              type="button"
              className="bk-btn bk-btn--primary"
              onClick={() => {
                void navigator.clipboard?.writeText(generatedLink.url);
                setNotice('Activation link copied to clipboard.');
              }}
            >
              Copy Activation Link
            </button>
          </div>
        </div>
      )}

      <div className="bk-admin-card" style={{ display: 'grid', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Partner Applications &amp; Commercial Plan Assignment</h3>
          <div className="bk-admin-row-actions" role="group" aria-label="Application status filters">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'PENDING_REVIEW', label: 'Pending Review' },
              { id: 'APPROVED_AWAITING_ACTIVATION', label: 'Awaiting Activation' },
              { id: 'ACTIVATED', label: 'Activated' },
              { id: 'REJECTED', label: 'Rejected' },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                className={appFilter === pill.id ? 'bk-btn bk-btn--primary' : 'bk-btn bk-btn--secondary'}
                onClick={() => setAppFilter(pill.id)}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        <table className="bk-table">
          <thead>
            <tr>
              <th>Ref</th>
              <th>Business &amp; Contact</th>
              <th>Category &amp; Address</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {applications.map((app) => (
              <tr key={app.id}>
                <td data-label="Ref">{app.application_ref}</td>
                <td data-label="Business">
                  <strong>{app.business_name}</strong>
                  <br />
                  {app.owner_name} · {app.phone}
                  <br />
                  {app.email}
                </td>
                <td data-label="Address">
                  {app.category} · {app.locality}, {app.city}
                  <br />
                  {app.full_address}
                  {(app.gst_number || app.udyam_number || app.fssai_number) && (
                    <>
                      <br />
                      <small>
                        {app.gst_number ? `GST: ${app.gst_number} ` : ''}
                        {app.udyam_number ? `Udyam: ${app.udyam_number} ` : ''}
                        {app.fssai_number ? `FSSAI: ${app.fssai_number}` : ''}
                      </small>
                    </>
                  )}
                </td>
                <td data-label="Status">
                  <StatusBadge
                    tone={
                      app.status === 'ACTIVATED'
                        ? 'confirmed'
                        : app.status === 'REJECTED'
                          ? 'error'
                          : 'requested'
                    }
                    label={app.status}
                  />
                </td>
                <td data-label="Actions">
                  <div className="bk-admin-row-actions">
                    <button
                      type="button"
                      className="bk-btn bk-btn--primary"
                      onClick={() => openApplicationDrawer(app)}
                    >
                      {app.status === 'PENDING_REVIEW' ? 'Review & Assign Plan' : 'View Details'}
                    </button>
                    {app.status === 'APPROVED_AWAITING_ACTIVATION' && (
                      <button
                        type="button"
                        className="bk-btn bk-btn--secondary"
                        onClick={() => void resendApplicationLink(app)}
                      >
                        Resend 72h Activation Link
                      </button>
                    )}
                    {app.status === 'PENDING_REVIEW' && (
                      <button
                        type="button"
                        className="bk-btn bk-btn--secondary"
                        onClick={() => setRejectModalApp(app)}
                      >
                        Reject
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {applications.length === 0 && (
              <tr>
                <td colSpan={5}>No partner applications found for this filter.</td>
              </tr>
            )}
          </tbody>
        </table>

        {selectedApp && (
          <aside
            aria-label="Partner application detail drawer"
            className="bk-admin-card"
            style={{
              borderColor: 'var(--bk-primary)',
              background: 'var(--bk-canvas)',
              display: 'grid',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <h4 style={{ margin: 0 }}>
                {selectedApp.business_name} ({selectedApp.application_ref})
              </h4>
              <button
                type="button"
                className="bk-btn bk-btn--secondary"
                onClick={() => setSelectedApp(null)}
              >
                Close Drawer
              </button>
            </div>
            <div style={{ display: 'grid', gap: '0.25rem', fontSize: '0.9rem' }}>
              <span><strong>Owner:</strong> {selectedApp.owner_name}</span>
              <span><strong>Phone:</strong> {selectedApp.phone} · <strong>Email:</strong> {selectedApp.email}</span>
              <span><strong>Category:</strong> {selectedApp.category} · <strong>Location:</strong> {selectedApp.locality}, {selectedApp.city}</span>
              <span><strong>Address:</strong> {selectedApp.full_address}</span>
              <span>
                <strong>Registrations:</strong>{' '}
                {selectedApp.gst_number ? `GST ${selectedApp.gst_number}` : 'No GST'} ·{' '}
                {selectedApp.udyam_number ? `Udyam ${selectedApp.udyam_number}` : 'No Udyam'} ·{' '}
                {selectedApp.fssai_number ? `FSSAI ${selectedApp.fssai_number}` : 'No FSSAI'}
              </span>
            </div>

            {selectedApp.status === 'PENDING_REVIEW' && (
              <div style={{ display: 'grid', gap: '0.75rem', borderTop: '1px solid var(--bk-divider)', paddingTop: '0.75rem' }}>
                <strong>Approve &amp; Assign Commercial Plan</strong>
                <div className="bk-admin-row-actions" role="radiogroup" aria-label="Commercial model">
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', minHeight: '44px' }}>
                    <input
                      type="radio"
                      name="planMode"
                      checked={planMode === 'SUBSCRIPTION'}
                      onChange={() => setPlanMode('SUBSCRIPTION')}
                    />
                    Model A: Monthly Subscription (0% commission)
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', minHeight: '44px' }}>
                    <input
                      type="radio"
                      name="planMode"
                      checked={planMode === 'COMMISSION'}
                      onChange={() => setPlanMode('COMMISSION')}
                    />
                    Model B: Commission Per Completed Booking (₹0/mo)
                  </label>
                </div>

                <div className="bk-admin-row-actions">
                  {planMode === 'SUBSCRIPTION' ? (
                    <label>
                      Subscription Tier{' '}
                      <select
                        value={subTier}
                        onChange={(e) =>
                          setSubTier(e.target.value as 'FREE_TRIAL' | 'BASIC_499' | 'BUSINESS_PRO_999')
                        }
                        style={{ minHeight: '44px' }}
                      >
                        <option value="FREE_TRIAL">Free Trial ₹0/mo (0% booking commission)</option>
                        <option value="BASIC_499">Basic ₹499/mo (0% booking commission)</option>
                        <option value="BUSINESS_PRO_999">Business Pro ₹999/mo (0% booking commission)</option>
                      </select>
                    </label>
                  ) : (
                    <label>
                      Commission Rate (%){' '}
                      <input
                        type="number"
                        min="0.5"
                        max="50"
                        step="0.5"
                        value={commRate}
                        onChange={(e) => setCommRate(e.target.value)}
                        style={{ minHeight: '44px', width: '7rem', padding: '0.4rem', fontVariantNumeric: 'tabular-nums' }}
                      />
                    </label>
                  )}
                  <label>
                    One-Time Onboarding Fee (₹){' '}
                    <input
                      type="number"
                      min="0"
                      value={onboardingFee}
                      onChange={(e) => setOnboardingFee(e.target.value)}
                      style={{ minHeight: '44px', width: '7rem', padding: '0.4rem', fontVariantNumeric: 'tabular-nums' }}
                    />
                  </label>
                </div>

                <div className="bk-admin-row-actions">
                  <button
                    type="button"
                    className="bk-btn bk-btn--primary"
                    onClick={() => void approveApplication(selectedApp)}
                  >
                    Approve &amp; Generate 72h Activation Link
                  </button>
                  <button
                    type="button"
                    className="bk-btn bk-btn--secondary"
                    onClick={() => setRejectModalApp(selectedApp)}
                  >
                    Reject Application
                  </button>
                </div>
              </div>
            )}
          </aside>
        )}

        {rejectModalApp && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Reject partner application"
            className="bk-admin-card"
            style={{
              borderColor: 'var(--bk-status-error-border)',
              background: 'var(--bk-status-error-bg)',
              display: 'grid',
              gap: '0.6rem',
            }}
          >
            <strong>Reject {rejectModalApp.business_name} ({rejectModalApp.application_ref})</strong>
            <label>
              Mandatory Rejection Reason
              <input
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why the application was rejected"
                style={{ width: '100%', minHeight: '44px', padding: '0.5rem' }}
              />
            </label>
            <div className="bk-admin-row-actions">
              <button
                type="button"
                className="bk-btn bk-btn--primary"
                onClick={() => void confirmRejectApplication()}
              >
                Confirm Rejection
              </button>
              <button
                type="button"
                className="bk-btn bk-btn--secondary"
                onClick={() => {
                  setRejectModalApp(null);
                  setRejectReason('');
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="bk-admin-card">
        <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.75rem' }}>
          Decision Reason (required for Approve / Reject / Request Changes)
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Trade licence & address proof verified"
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
                <td data-label="Status">{p.status}</td>
                <td data-label="Verification">
                  <StatusBadge
                    tone={p.verification_status === 'APPROVED' ? 'confirmed' : 'requested'}
                    label={p.verification_status}
                  />
                </td>
                <td data-label="Actions">
                  <div className="bk-admin-row-actions">
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void inspectDocs(p.id)}
                    >
                      Inspect KYC Docs
                    </button>
                    <button
                      type="button"
                      className="bk-btn bk-btn--primary"
                      onClick={() => void decide(p, 'APPROVED')}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void decide(p, 'CHANGES_REQUESTED')}
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void decide(p, 'REJECTED')}
                    >
                      Reject
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {providers.length === 0 && (
              <tr>
                <td colSpan={5}>No providers awaiting verification.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selectedId && (
        <div className="bk-admin-card">
          <h3 style={{ marginTop: 0 }}>Private KYC Documents</h3>
          <table className="bk-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Upload</th>
                <th>Review</th>
                <th>Expires</th>
                <th>Download</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td data-label="Type">{d.document_type}</td>
                  <td data-label="Upload">{d.upload_status}</td>
                  <td data-label="Review">{d.review_status}</td>
                  <td data-label="Expires">{d.expires_on ?? '—'}</td>
                  <td data-label="Download">
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void openSignedDoc(selectedId, d.id)}
                    >
                      Open 5m Signed URL
                    </button>
                  </td>
                </tr>
              ))}
              {docs.length === 0 && (
                <tr>
                  <td colSpan={5}>No uploaded verification documents for this provider.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
