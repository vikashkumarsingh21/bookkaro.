'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Button, InputField } from '@bookkaro/ui';
import { createSupabaseBrowserClient } from '../lib/supabase/client';
import { loadWebPublicConfig, sanitizeInternalReturnUrl } from '../lib/env';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeInternalReturnUrl(searchParams.get('next'));
  const config = loadWebPublicConfig();

  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [address, setAddress] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    searchParams.get('error') === 'auth_callback'
      ? 'This sign-in link expired or could not be verified. Start again in this browser.'
      : '',
  );
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (!cooldown) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);
  const callback = () => {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie =
      'bk_auth_next=' +
      encodeURIComponent(nextPath) +
      '; Path=/auth/callback; Max-Age=3600; SameSite=Lax' +
      secure;
    return new URL('/auth/callback', location.origin).href;
  };
  async function authenticate(action: 'google' | 'send' | 'verify') {
    if (busy) return;
    setError('');
    const client = createSupabaseBrowserClient();
    if (!client) {
      setError('Sign-in is temporarily unavailable.');
      return;
    }
    setBusy(true);
    try {
      const phone = '+91' + address.replace(/[^0-9]/g, '').replace(/^91(?=\d{10}$)/, '');
      const email = address.trim();
      if (action === 'google') {
        const result = await client.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: callback() },
        });
        if (result.error) throw result.error;
        return;
      }
      if (method === 'phone' && !/^\+91\d{10}$/.test(phone))
        throw Error('Enter a 10-digit Indian mobile number.');
      if (action === 'send') {
        const result = await client.auth.signInWithOtp(
          method === 'email'
            ? { email, options: { emailRedirectTo: callback() } }
            : { phone, options: { shouldCreateUser: false } },
        );
        if (result.error) throw result.error;
        setSent(true);
        setCooldown(60);
      } else {
        const token = code.trim();
        const result = await client.auth.verifyOtp(
          method === 'email' ? { email, token, type: 'email' } : { phone, token, type: 'sms' },
        );
        if (result.error) throw result.error;
        router.replace(nextPath);
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  function changeMethod() {
    setMethod(method === 'email' ? 'phone' : 'email');
    setAddress('');
    setSent(false);
    setCode('');
    setError('');
  }
  return (
    <section className="bk-login-panel">
      <h1>Sign in to BOOKKARO</h1>
      {!config.supabaseConfigured && <p role="status">Sign-in is temporarily unavailable.</p>}
      {!sent && (
        <Button
          type="button"
          variant="secondary"
          disabled={busy || !config.supabaseConfigured}
          onClick={() => void authenticate('google')}
        >
          Continue with Google
        </Button>
      )}
      <form
        className="bk-live-form"
        onSubmit={(event) => {
          event.preventDefault();
          void authenticate(sent ? 'verify' : 'send');
        }}
      >
        {!sent ? (
          <InputField
            id="login-address"
            label={method === 'email' ? 'Email address' : 'Registered mobile number'}
            type={method === 'email' ? 'email' : 'tel'}
            autoComplete={method === 'email' ? 'email' : 'tel'}
            value={address}
            required
            onChange={(event) => setAddress(event.target.value)}
          />
        ) : (
          <>
            <p role="status">
              {method === 'email'
                ? 'Check your email for a sign-in link or one-time code. Open links in this browser.'
                : 'Enter the code sent to your registered number.'}{' '}
              <strong>{address}</strong>
            </p>
            <InputField
              id="login-code"
              label="One-time code"
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6,10}"
              value={code}
              required
              onChange={(event) => setCode(event.target.value)}
            />
          </>
        )}
        <Button type="submit" variant="primary" disabled={busy || !config.supabaseConfigured}>
          {busy
            ? 'Please wait…'
            : sent
              ? 'Verify code'
              : method === 'email'
                ? 'Continue with email'
                : 'Send SMS code'}
        </Button>
      </form>
      {sent && (
        <>
          <button
            type="button"
            className="bk-btn bk-btn--secondary"
            disabled={busy || cooldown > 0}
            onClick={() => void authenticate('send')}
          >
            {cooldown ? 'Resend in ' + cooldown + 's' : 'Resend'}
          </button>{' '}
          <button
            type="button"
            className="bk-btn bk-btn--secondary"
            disabled={busy}
            onClick={() => {
              setSent(false);
              setCode('');
              setError('');
            }}
          >
            Change {method === 'email' ? 'email' : 'number'}
          </button>
        </>
      )}
      {!sent && (
        <button
          type="button"
          className="bk-btn bk-btn--secondary"
          disabled={busy}
          onClick={changeMethod}
        >
          {method === 'email' ? 'Use an existing phone account' : 'Use email instead'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <Link href="/">Back to discovery</Link>
    </section>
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
