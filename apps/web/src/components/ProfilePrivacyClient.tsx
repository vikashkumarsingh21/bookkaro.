'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAdminApi } from './admin/useAdminApi';
import { SignOut } from './SignOut';

interface MeProfile {
  userId: string;
  displayName?: string;
  phoneE164?: string | null;
  contactPreferences?: {
    marketingOptIn?: boolean;
    smsUpdates?: boolean;
    emailUpdates?: boolean;
  };
}

export function ProfilePrivacyClient() {
  const { request } = useAdminApi();
  const [displayName, setDisplayName] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [smsUpdates, setSmsUpdates] = useState(true);
  const [emailUpdates, setEmailUpdates] = useState(true);
  const [notice, setNotice] = useState('');
  const [privacyReason, setPrivacyReason] = useState('');

  const load = useCallback(async () => {
    const res = await request<MeProfile>('/me');
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setDisplayName(res.data.displayName ?? '');
    setMarketingOptIn(Boolean(res.data.contactPreferences?.marketingOptIn));
    setSmsUpdates(res.data.contactPreferences?.smsUpdates ?? true);
    setEmailUpdates(res.data.contactPreferences?.emailUpdates ?? true);
  }, [request]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setNotice('');
    const res = await request('/me', {
      method: 'PATCH',
      body: {
        displayName: displayName.trim(),
        contactPreferences: {
          marketingOptIn,
          smsUpdates,
          emailUpdates,
        },
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Profile and communication preferences updated.');
  }

  async function submitPrivacyRequest(requestType: 'EXPORT' | 'DELETION') {
    setNotice('');
    const res = await request<{ requestRef?: string }>('/me/privacy-requests', {
      method: 'POST',
      body: {
        requestType,
        reason: privacyReason.trim() || `Customer requested ${requestType.toLowerCase()}`,
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setPrivacyReason('');
    setNotice(
      `Privacy ${requestType.toLowerCase()} case created${res.data.requestRef ? ` (${res.data.requestRef})` : ''}.`,
    );
  }

  return (
    <div className="bk-live" style={{ display: 'grid', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <h1 style={{ margin: 0 }}>Profile &amp; Privacy</h1>
        <SignOut />
      </div>

      {notice && <p role="status">{notice}</p>}

      <form className="bk-live-form" onSubmit={(e) => void saveProfile(e)}>
        <h2 style={{ margin: 0 }}>Profile &amp; Communication Preferences</h2>
        <label>
          Display Name
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 500 }}>
          <input
            type="checkbox"
            checked={smsUpdates}
            onChange={(e) => setSmsUpdates(e.target.checked)}
          />
          Transactional booking updates via SMS
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 500 }}>
          <input
            type="checkbox"
            checked={emailUpdates}
            onChange={(e) => setEmailUpdates(e.target.checked)}
          />
          Transactional booking updates via Email
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 500 }}>
          <input
            type="checkbox"
            checked={marketingOptIn}
            onChange={(e) => setMarketingOptIn(e.target.checked)}
          />
          Optional promotional updates (off by default; withdrawing never suppresses booking alerts)
        </label>
        <button className="bk-btn bk-btn--primary" type="submit">
          Save Preferences
        </button>
      </form>

      <div className="bk-admin-card" style={{ display: 'grid', gap: '0.75rem' }}>
        <h2 style={{ margin: 0 }}>Data Export &amp; Account Deletion (DPDP)</h2>
        <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
          Submit a trackable privacy request. Retained financial and booking records follow statutory retention policy.
        </p>
        <label style={{ display: 'block', fontWeight: 600 }}>
          Notes (optional)
          <input
            value={privacyReason}
            onChange={(e) => setPrivacyReason(e.target.value)}
            placeholder="Reason or scope details"
            style={{ display: 'block', width: '100%', minHeight: '44px', marginTop: '0.3rem', padding: '0.5rem' }}
          />
        </label>
        <div className="bk-admin-row-actions">
          <button
            type="button"
            className="bk-btn bk-btn--secondary"
            onClick={() => void submitPrivacyRequest('EXPORT')}
          >
            Request Data Export
          </button>
          <button
            type="button"
            className="bk-btn bk-btn--secondary"
            onClick={() => void submitPrivacyRequest('DELETION')}
          >
            Request Account Deletion
          </button>
        </div>
      </div>
    </div>
  );
}
