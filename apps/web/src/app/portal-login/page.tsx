'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { StatusBadge } from '@bookkaro/ui';
import { callDomainApi } from '../../lib/api-client';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

function PortalLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activatedParam = searchParams.get('activated');
  const activated = activatedParam === 'true' || activatedParam === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const res = await callDomainApi<{ redirectTo: string }>('/auth/portal-login', {
      method: 'POST',
      body: { email: email.trim(), password },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.replace(res.data.redirectTo);
    router.refresh();
  }

  return (
    <div className="bk-live">
      <div className="bk-login-panel" style={{ maxWidth: '28rem', margin: '0 auto' }}>
        <div>
          <StatusBadge tone="demo" label="Partner &amp; Operations Access" />
        </div>
        <h1>BOOKKARO Partner &amp; Admin Portal</h1>
        <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
          Sign in with your verified business or BOOKKARO operations email and password.
        </p>

        {activated && (
          <p
            role="status"
            style={{
              margin: 0,
              padding: '0.75rem',
              background: 'var(--bk-status-confirmed-bg)',
              color: 'var(--bk-status-confirmed-fg)',
              borderRadius: '0.35rem',
            }}
          >
            Account activated. Sign in with your email and new password.
          </p>
        )}

        <form className="bk-live-form" onSubmit={(e) => void onSubmit(e)} style={{ margin: 0 }}>
          <label>
            Work Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button type="submit" className="bk-btn bk-btn--primary" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in to Portal'}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>

        <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--bk-text-secondary)' }}>
          New business? <Link href="/partner/apply">Apply to partner with BOOKKARO</Link>
        </p>
      </div>
    </div>
  );
}

export default function PortalLoginPage() {
  return (
    <>
      <SiteHeader activePath="/portal-login" />
      <main id="main-content">
        <Suspense fallback={<div className="bk-live">Loading portal sign-in…</div>}>
          <PortalLoginInner />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
