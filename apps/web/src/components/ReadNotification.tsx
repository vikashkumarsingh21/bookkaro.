'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '../lib/supabase/client';
import { callDomainApi } from '../lib/api-client';

export function ReadNotification({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function markRead() {
    setBusy(true);
    try {
      const session = await createSupabaseBrowserClient()?.auth.getSession();
      if (!session?.data.session) {
        setNotice('Sign in again.');
        return;
      }
      const result = await callDomainApi('/notifications/' + id + '/read', {
        method: 'POST',
        accessToken: session.data.session.access_token,
      });
      if (result.ok) router.refresh();
      else setNotice(result.error.message);
    } catch {
      setNotice('Unable to update the notification.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="bk-btn bk-btn--secondary"
        disabled={busy}
        onClick={() => void markRead()}
      >
        Mark as read
      </button>
      <span role="status">{notice}</span>
    </>
  );
}
