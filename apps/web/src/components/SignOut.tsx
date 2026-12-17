'use client';
import { useState } from 'react';
import { createSupabaseBrowserClient } from '../lib/supabase/client';
import { callDomainApi } from '../lib/api-client';

export function SignOut() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function logout() {
    setBusy(true);
    try {
      const auth = createSupabaseBrowserClient()?.auth;
      const token = auth ? (await auth.getSession()).data.session?.access_token : undefined;
      const revoked = await callDomainApi('/auth/logout', { method: 'POST', accessToken: token });
      if (!revoked.ok && revoked.status !== 401) {
        setMessage('Could not revoke your session. Retry sign out.');
        return;
      }
      if (auth) {
        await auth.signOut();
      }
      window.location.assign('/');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="bk-btn bk-btn--secondary" disabled={busy} onClick={() => void logout()}>
        Sign out
      </button>
      {message && <p role="alert">{message}</p>}
    </>
  );
}
