'use client';
import { useState, useRef, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { callDomainApi } from '../lib/api-client';
import { createSupabaseBrowserClient } from '../lib/supabase/client';

export function WithdrawRequest({ id, version }: { id: string; version: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const retry = useRef<{ reason: string; version: number; key: string } | null>(null);
  async function withdraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
    if (!reason) {
      setNotice('Enter a reason for withdrawing the request.');
      return;
    }
    setBusy(true);
    try {
      const session = await createSupabaseBrowserClient()?.auth.getSession();
      if (!session?.data.session) {
        setNotice('Sign in again.');
        return;
      }
      if (retry.current?.reason !== reason || retry.current.version !== version)
        retry.current = { reason, version, key: crypto.randomUUID() };
      const result = await callDomainApi('/bookings/' + id + '/cancel', {
        method: 'POST',
        accessToken: session.data.session.access_token,
        idempotencyKey: retry.current.key,
        body: { reason, expectedVersion: version },
      });
      setNotice(result.ok ? 'Request withdrawn.' : result.error.message);
      if (result.ok || result.status === 409) router.refresh();
    } catch {
      setNotice('Unable to withdraw your request. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>Withdraw request</summary>
      <form onSubmit={withdraw}>
        <label>
          Reason <input name="reason" required maxLength={500} />
        </label>{' '}
        <button type="submit" className="bk-btn bk-btn--secondary" disabled={busy}>
          Confirm withdrawal
        </button>
        <p role="status">{notice}</p>
      </form>
    </details>
  );
}
