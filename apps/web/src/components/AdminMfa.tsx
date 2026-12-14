'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '../lib/supabase/client';

export function AdminMfa() {
  const [factor, setFactor] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const mfa = createSupabaseBrowserClient()?.auth.mfa;
      if (!mfa) throw Error('Authentication unavailable.');
      if (!factor) {
        const list = await mfa.listFactors();
        if (list.error) throw list.error;
        const active = list.data.totp[0];
        if (active) setFactor(active.id);
        else {
          const enrollment = await mfa.enroll({ factorType: 'totp' });
          if (enrollment.error) throw enrollment.error;
          setFactor(enrollment.data.id);
          setSecret(enrollment.data.totp.secret);
        }
      } else {
        const result = await mfa.challengeAndVerify({ factorId: factor, code });
        if (result.error) throw result.error;
        setSecret('');
        router.refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="bk-live-form" onSubmit={verify}>
      <p>Verify your operations session with an authenticator app.</p>
      {secret && (
        <p>
          Add this account key to your authenticator app: <code>{secret}</code>
        </p>
      )}
      {factor && (
        <label>
          Six-digit code
          <input
            required
            pattern="[0-9]{6}"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      )}
      <button disabled={busy} className="bk-btn bk-btn--primary">
        {factor ? 'Verify code' : 'Open authenticator setup'}
      </button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}
