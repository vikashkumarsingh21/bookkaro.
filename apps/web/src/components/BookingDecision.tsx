'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '../lib/supabase/client';
import { callDomainApi } from '../lib/api-client';

export function BookingDecision({ id, version }: { id: string; version: number }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reason, setReason] = useState('');
  const keys = useRef<Record<string, string>>({});
  const router = useRouter();
  async function decide(action: 'accept' | 'decline') {
    setBusy(true);
    try {
      const session = await createSupabaseBrowserClient()?.auth.getSession();
      if (!session?.data.session) {
        setNotice('Sign in again.');
        return;
      }
      const operation = action + version + (action === 'decline' ? reason.trim() : '');
      const res = await callDomainApi('/bookings/' + id + '/' + action, {
        method: 'POST',
        accessToken: session.data.session.access_token,
        body: {
          expectedVersion: version,
          reason: action === 'decline' ? reason.trim() : undefined,
        },
        idempotencyKey: (keys.current[operation] ??= crypto.randomUUID()),
      });
      setNotice(res.ok ? 'Decision saved.' : res.error.message);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="bk-btn bk-btn--primary"
        disabled={busy}
        onClick={() => void decide('accept')}
      >
        Confirm booking
      </button>{' '}
      <label>
        Reason for declining{' '}
        <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </label>
      <button
        className="bk-btn bk-btn--secondary"
        disabled={busy || !reason.trim()}
        onClick={() => void decide('decline')}
      >
        Decline
      </button>
      <p role="status">{notice}</p>
    </>
  );
}
