'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { DEFAULT_PLANNING_CITY } from '@bookkaro/contracts';
import { StatusBadge } from '@bookkaro/ui';
import { callDomainApi } from '../../../lib/api-client';
import { SiteHeader } from '../../../components/SiteHeader';
import { SiteFooter } from '../../../components/SiteFooter';

export default function PartnerApplyPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<{ application_ref: string; business_name: string } | null>(
    null,
  );

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const res = await callDomainApi<{
      application: { application_ref: string; business_name: string };
    }>('/partner/apply', {
      method: 'POST',
      body: {
        businessName: String(form.get('businessName') ?? ''),
        ownerName: String(form.get('ownerName') ?? ''),
        phone: String(form.get('mobileNumber') ?? ''),
        email: String(form.get('email') ?? ''),
        city: String(form.get('city') ?? DEFAULT_PLANNING_CITY),
        category: String(form.get('categoryCode') ?? 'HOTELS'),
        locality: String(form.get('locality') ?? ''),
        fullAddress: String(form.get('fullAddress') ?? ''),
        gstNumber: String(form.get('gstNumber') ?? ''),
        udyamNumber: String(form.get('udyamNumber') ?? ''),
        fssaiNumber: String(form.get('fssaiNumber') ?? ''),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setReceipt(res.data.application);
  }

  return (
    <>
      <SiteHeader activePath="/partner/apply" />
      <main className="bk-live" id="main-content">
        {receipt ? (
          <article style={{ display: 'grid', gap: '0.75rem' }}>
            <div>
              <StatusBadge tone="requested" label="Pending Review" />
            </div>
            <h1 style={{ margin: 0 }}>Application Received</h1>
            <p style={{ margin: 0 }}>
              Reference <strong>{receipt.application_ref}</strong> for{' '}
              <strong>{receipt.business_name}</strong> has been submitted for BOOKKARO onboarding
              verification.
            </p>
            <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
              Our team will call you to verify your business and commercial plan. Once approved, you
              will receive a 72-hour activation link to set your portal password.
            </p>
            <div>
              <Link href="/" className="bk-btn bk-btn--secondary" style={{ textDecoration: 'none' }}>
                Back to Home
              </Link>
            </div>
          </article>
        ) : (
          <>
            <StatusBadge tone="demo" label="Partner Onboarding · Patna Launch" />
            <h1 style={{ margin: '0.5rem 0 0.25rem' }}>List Your Business on BOOKKARO</h1>
            <p style={{ margin: '0 0 1rem', color: 'var(--bk-text-secondary)' }}>
              Submit your business details for verification. No password is needed now — approved
              partners receive a 72-hour activation link.
            </p>

            <aside
              aria-label="Onboarding steps"
              style={{
                backgroundColor: 'var(--bk-surface)',
                border: '1px solid var(--bk-divider)',
                borderRadius: 'var(--bk-radius-md)',
                padding: '12px 14px',
                marginBottom: '1rem',
                display: 'grid',
                gap: '6px',
              }}
            >
              <strong style={{ fontSize: '0.875rem', color: 'var(--bk-text)' }}>
                How 3-step partner onboarding works
              </strong>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--bk-text-secondary)' }}>
                1. Submit Application &rarr; 2. Verification Call &amp; Plan Selection &rarr; 3.
                Receive 72-Hour Activation Link
              </p>
            </aside>

            <form className="bk-live-form" onSubmit={(e) => void onSubmit(e)}>
              <label>
                Business Name
                <input name="businessName" required />
              </label>
              <label>
                Owner / Authorized Contact Name
                <input name="ownerName" required />
              </label>
              <label>
                Mobile Number (10 digits)
                <input name="mobileNumber" type="tel" placeholder="9800000001" required />
              </label>
              <label>
                Business Email
                <input name="email" type="email" required />
              </label>
              <label>
                Category
                <select name="categoryCode" defaultValue="HOTELS">
                  <option value="HOTELS">Hotels &amp; Stays</option>
                  <option value="RESTAURANTS">Restaurants &amp; Dining</option>
                  <option value="SALON_SPA">Salon &amp; Spa</option>
                </select>
              </label>
              <label>
                City
                <input name="city" defaultValue={DEFAULT_PLANNING_CITY} required />
              </label>
              <label>
                Locality / Area
                <input name="locality" placeholder="e.g., Boring Road, Fraser Road" required />
              </label>
              <label>
                Full Street Address
                <textarea name="fullAddress" rows={2} required />
              </label>
              <label>
                GST Number (optional)
                <input name="gstNumber" />
              </label>
              <label>
                Udyam Registration Number (optional)
                <input name="udyamNumber" />
              </label>
              <label>
                FSSAI Number (optional, recommended for Restaurants)
                <input name="fssaiNumber" />
              </label>
              <button type="submit" className="bk-btn bk-btn--primary" disabled={busy}>
                {busy ? 'Submitting application…' : 'Submit Partner Application'}
              </button>
              {error && <p role="alert">{error}</p>}
            </form>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
