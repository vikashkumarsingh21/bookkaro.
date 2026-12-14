'use client';
import { useState, type FormEvent } from 'react';
import { createSupabaseBrowserClient } from '../lib/supabase/client';

export function BookingPhoneVerification({ onVerified }: { onVerified: () => void }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const client = createSupabaseBrowserClient();
      if (!client) throw Error('Phone verification is temporarily unavailable.');
      const digits = phone.replace(/[\s()+-]/g, '').replace(/^91(?=\d{10}$)/, '');
      if (!/^\d{10}$/.test(digits)) throw Error('Enter your 10-digit Indian mobile number.');
      const number = '+91' + digits;
      if (!sent) {
        const result = await client.auth.updateUser({ phone: number });
        if (result.error) throw result.error;
        setSent(true);
      } else {
        const result = await client.auth.verifyOtp({
          phone: number,
          token: code.trim(),
          type: 'phone_change',
        });
        if (result.error) throw result.error;
        const fresh = await client.auth.refreshSession();
        if (fresh.error) throw fresh.error;
        onVerified();
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Verification failed. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="bk-live-form" onSubmit={submit}>
      <h2>Verify your booking contact</h2>
      <p>Your provider needs a verified mobile number for this booking.</p>
      <label>
        Indian mobile number{' '}
        <input
          type="tel"
          autoComplete="tel"
          required
          value={phone}
          disabled={sent}
          onChange={(e) => setPhone(e.target.value)}
        />
      </label>
      {sent && (
        <label>
          SMS code{' '}
          <input
            required
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6,10}"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      )}
      <button className="bk-btn bk-btn--primary" disabled={busy}>
        {sent ? 'Verify mobile number' : 'Send verification code'}
      </button>
      {sent && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setSent(false);
            setCode('');
          }}
        >
          Change number or resend
        </button>
      )}
      {notice && <p role="alert">{notice}</p>}
    </form>
  );
}
