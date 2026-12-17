'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { StatusBadge } from '@bookkaro/ui';
import { callDomainApi } from '../../lib/api-client';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

interface CommercialModelInfo {
  modelType?: 'SUBSCRIPTION' | 'COMMISSION' | null;
  subscriptionTier?: string | null;
  monthlyFeeMinor?: number | null;
  commissionRateBps?: number | null;
  onboardingFeeMinor?: number | null;
  gracePeriodDays?: number | null;
}

interface ValidationResult {
  valid: boolean;
  reason?: string;
  businessName?: string;
  ownerName?: string;
  email?: string;
  commercialModel?: CommercialModelInfo;
}

function formatCommercialSummary(model?: CommercialModelInfo): string {
  if (!model?.modelType) return 'Assigned during approval';
  if (model.modelType === 'SUBSCRIPTION') {
    const monthlyInr = ((model.monthlyFeeMinor ?? 0) / 100).toLocaleString('en-IN');
    const tier = model.subscriptionTier ?? 'BASIC';
    return `Subscription (${tier} · ₹${monthlyInr}/month)`;
  }
  const pct = ((model.commissionRateBps ?? 0) / 100).toFixed(2).replace(/\.00$/, '');
  return `Commission (${pct}% per completed booking · ₹0/month)`;
}

function getPasswordStrengthHint(pw: string): string {
  if (!pw) return 'Minimum 8 characters. Mix uppercase, numbers, and symbols.';
  if (pw.length < 8) return 'Too short — enter at least 8 characters.';
  const checks = [/[A-Z]/.test(pw), /[a-z]/.test(pw), /[0-9]/.test(pw), /[^A-Za-z0-9]/.test(pw)];
  const score = checks.filter(Boolean).length;
  if (score >= 3 && pw.length >= 10) return 'Strong password.';
  if (score >= 2) return 'Acceptable password — adding a symbol or number makes it stronger.';
  return 'Weak password — add uppercase letters, numbers, or symbols.';
}

function ActivateInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [state, setState] = useState<ValidationResult | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function check() {
      const res = await callDomainApi<ValidationResult>(
        `/auth/activate/validate?token=${encodeURIComponent(token)}`,
      );
      if (!active) return;
      if (!res.ok) {
        setState({ valid: false, reason: res.error.message });
      } else {
        setState(res.data);
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    const res = await callDomainApi('/auth/activate', {
      method: 'POST',
      body: { token, password, confirmPassword },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.replace('/portal-login?activated=true');
  }

  return (
    <div className="bk-live">
      {!state ? (
        <article
          aria-busy="true"
          aria-label="Validating activation link"
          style={{
            maxWidth: '30rem',
            margin: '0 auto',
            padding: '1.25rem',
            background: 'var(--bk-surface)',
            border: '1px solid var(--bk-divider)',
            borderRadius: 'var(--bk-radius-md)',
            display: 'grid',
            gap: '0.75rem',
          }}
        >
          <div style={{ height: '1.25rem', width: '45%', background: 'var(--bk-divider)', borderRadius: '4px' }} />
          <div style={{ height: '2rem', width: '80%', background: 'var(--bk-divider)', borderRadius: '4px' }} />
          <div style={{ height: '2.75rem', width: '100%', background: 'var(--bk-canvas)', borderRadius: '4px' }} />
          <div style={{ height: '2.75rem', width: '100%', background: 'var(--bk-canvas)', borderRadius: '4px' }} />
        </article>
      ) : !state.valid ? (
        <article
          style={{
            maxWidth: '30rem',
            margin: '0 auto',
            padding: '1.25rem',
            background: 'var(--bk-surface)',
            border: '1px solid var(--bk-divider)',
            borderRadius: 'var(--bk-radius-md)',
            display: 'grid',
            gap: '0.75rem',
          }}
        >
          <div>
            <StatusBadge tone="error" label="Activation Link Expired or Invalid" />
          </div>
          <h1 style={{ margin: 0 }}>Activation Link Unavailable</h1>
          <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
            This 72-hour activation link has expired or has already been used. Please contact
            BOOKKARO Partner Support for a new link.
          </p>
          <div>
            <Link href="/contact" className="bk-btn bk-btn--secondary" style={{ textDecoration: 'none' }}>
              Contact BOOKKARO Partner Support
            </Link>
          </div>
        </article>
      ) : (
        <div className="bk-login-panel" style={{ maxWidth: '30rem', margin: '0 auto' }}>
          <div>
            <StatusBadge tone="confirmed" label="72-Hour Activation Valid" />
          </div>
          <h1>Activate Partner Account</h1>
          <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
            Set your portal login password to activate <strong>{state.businessName}</strong>.
          </p>

          <form className="bk-live-form" onSubmit={(e) => void onSubmit(e)} style={{ margin: 0 }}>
            <label>
              Verified Business Name
              <input value={state.businessName ?? ''} readOnly disabled />
            </label>
            <label>
              Verified Login Email
              <input value={state.email ?? ''} readOnly disabled />
            </label>
            <label>
              Assigned Commercial Model
              <input
                value={formatCommercialSummary(state.commercialModel)}
                readOnly
                disabled
                style={{ fontVariantNumeric: 'tabular-nums' }}
              />
            </label>
            <label>
              Create Password (minimum 8 characters)
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <span style={{ fontSize: '0.78rem', color: 'var(--bk-text-secondary)' }}>
                {getPasswordStrengthHint(password)}
              </span>
            </label>
            <label>
              Confirm Password
              <input
                type="password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </label>
            <button type="submit" className="bk-btn bk-btn--primary" disabled={busy}>
              {busy ? 'Activating…' : 'Activate Account & Continue to Login'}
            </button>
            {error && <p role="alert">{error}</p>}
          </form>
        </div>
      )}
    </div>
  );
}

export default function ActivatePage() {
  return (
    <>
      <SiteHeader activePath="/activate" />
      <main id="main-content">
        <Suspense fallback={<div className="bk-live">Loading activation…</div>}>
          <ActivateInner />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
