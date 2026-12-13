'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Button, InputField, StatusBadge } from '@bookkaro/ui';
import { createSupabaseBrowserClient } from '../../lib/supabase/client';
import { loadWebPublicConfig, sanitizeInternalReturnUrl } from '../../lib/env';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeInternalReturnUrl(searchParams.get('next'));
  const config = loadWebPublicConfig();

  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'PHONE' | 'OTP'>('PHONE');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setTimeout(() => setCooldownSec((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSec]);

  function normalizeIndianPhone(raw: string): string | null {
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    return null;
  }

  async function handleRequestOtp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }

    setError(null);
    setStatusNotice(null);

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setStep('OTP');
      setStatusNotice(
        'Supabase Auth is not configured in this local environment (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY missing). Showing OTP form structure only; no live SMS was sent.',
      );
      return;
    }

    setLoading(true);
    const { error: otpError } = await supabase.auth.signInWithOtp({ phone: normalized });
    setLoading(false);

    if (otpError) {
      setError(otpError.message);
      return;
    }

    setCooldownSec(60);
    setStep('OTP');
    setStatusNotice(`One-time code sent to ${normalized}.`);
  }

  async function handleVerifyOtp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeIndianPhone(phone);
    if (!normalized || otp.trim().length !== 6) {
      setError('Enter the 6-digit verification code.');
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError(
        'Cannot verify OTP without live Supabase Auth credentials. Configure .env with Supabase Auth to enable real login.',
      );
      return;
    }

    setLoading(true);
    setError(null);
    const { error: verifyError } = await supabase.auth.verifyOtp({
      phone: normalized,
      token: otp.trim(),
      type: 'sms',
    });
    setLoading(false);

    if (verifyError) {
      setError(verifyError.message);
      return;
    }

    router.push(nextPath);
    router.refresh();
  }

  return (
    <div
      style={{
        backgroundColor: 'var(--bk-surface)',
        border: '1px solid var(--bk-divider)',
        borderRadius: 'var(--bk-radius-md)',
        padding: '24px',
      }}
    >
      <div style={{ marginBottom: '12px' }}>
        <StatusBadge
          tone={config.supabaseConfigured ? 'confirmed' : 'demo'}
          label={config.supabaseConfigured ? 'Supabase Phone OTP Active' : 'Auth Config Required'}
        />
      </div>

      <h1 style={{ margin: '0 0 8px', fontSize: '1.5rem', fontWeight: 800 }}>Customer sign in</h1>
      <p style={{ margin: '0 0 20px', color: 'var(--bk-text-secondary)', fontSize: '0.9375rem' }}>
        Public browsing does not require an account. Phone OTP verification authenticates your
        session before submitting booking requests.
      </p>

      {statusNotice ? (
        <p
          role="status"
          style={{
            margin: '0 0 16px',
            padding: '10px 12px',
            backgroundColor: 'var(--bk-surface-muted)',
            border: '1px solid var(--bk-divider)',
            borderRadius: 'var(--bk-radius-sm)',
            fontSize: '0.875rem',
          }}
        >
          {statusNotice}
        </p>
      ) : null}

      {step === 'PHONE' ? (
        <form onSubmit={handleRequestOtp} noValidate style={{ display: 'grid', gap: '16px' }}>
          <InputField
            id="login-phone"
            label="Indian mobile number (+91)"
            type="tel"
            inputMode="numeric"
            placeholder="10-digit mobile number"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={error ?? undefined}
            hint="Normalized to +91 E.164 format for Supabase Auth."
          />
          <Button type="submit" variant="primary" disabled={loading} style={{ width: '100%' }}>
            {loading ? 'Sending code…' : 'Send one-time code'}
          </Button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} noValidate style={{ display: 'grid', gap: '16px' }}>
          <InputField
            id="login-otp"
            label="6-digit one-time code"
            type="text"
            inputMode="numeric"
            placeholder="123456"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            error={error ?? undefined}
          />
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <Button type="submit" variant="primary" disabled={loading}>
              {loading ? 'Verifying…' : 'Verify & sign in'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={cooldownSec > 0 || loading}
              onClick={() => {
                setStep('PHONE');
                setError(null);
              }}
            >
              {cooldownSec > 0 ? `Wait ${cooldownSec}s` : 'Change number'}
            </Button>
          </div>
        </form>
      )}

      <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--bk-divider)' }}>
        <Link href="/" style={{ color: 'var(--bk-primary)', fontWeight: 600 }}>
          ← Back to public discovery
        </Link>
      </div>
    </div>
  );
}

export default function CustomerLoginPage() {
  return (
    <div>
      <SiteHeader activePath="/login" />
      <main id="main-content" style={{ maxWidth: '520px', margin: '0 auto', padding: '40px 16px' }}>
        <Suspense fallback={<div>Loading sign-in form…</div>}>
          <LoginFormInner />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
