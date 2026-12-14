'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { callDomainApi } from '../lib/api-client';
import { createSupabaseBrowserClient } from '../lib/supabase/client';

export function ProviderRegistration() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function register(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      const token = (await createSupabaseBrowserClient()?.auth.getSession())?.data.session
        ?.access_token;
      if (!token) {
        setMessage('Sign in again to register your business.');
        return;
      }
      const result = await callDomainApi('/providers/draft', {
        method: 'POST',
        accessToken: token,
        body: {
          displayName: fields.get('displayName'),
          legalName: fields.get('legalName'),
          primaryCategory: fields.get('category'),
        },
      });
      if (result.ok) router.refresh();
      else setMessage(result.error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={register} className="bk-live-form">
      <h2>Register your business</h2>
      <label>
        Business name
        <input name="displayName" required maxLength={160} />
      </label>
      <label>
        Legal name
        <input name="legalName" required maxLength={180} />
      </label>
      <label>
        Category
        <select name="category">
          <option value="HOTEL_STAY">Hotel</option>
          <option value="RESTAURANT_TABLE">Restaurant</option>
          <option value="SALON_APPOINTMENT">Salon &amp; spa</option>
        </select>
      </label>
      <p>Your draft stays private while your branch, offerings and verification are completed.</p>
      <button className="bk-btn bk-btn--primary" disabled={busy}>
        Register draft
      </button>
      <p role="status">{message}</p>
    </form>
  );
}
