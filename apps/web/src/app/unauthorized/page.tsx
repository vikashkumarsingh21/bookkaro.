import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusBadge } from '@bookkaro/ui';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';
import { SignOut } from '../../components/SignOut';

export const metadata: Metadata = {
  title: 'Access Denied (403) — BOOKKARO',
  robots: { index: false, follow: false },
};

export default function UnauthorizedPage() {
  return (
    <>
      <SiteHeader />
      <main className="bk-live" id="main-content">
        <article style={{ display: 'grid', gap: '0.85rem' }}>
          <div>
            <StatusBadge tone="error" label="403 · Access Denied" />
          </div>
          <h1 style={{ margin: 0 }}>You do not have permission to open this workspace</h1>
          <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
            Your current account role does not include access to this route. Return to your
            permitted workspace or sign out to switch accounts.
          </p>
          <div className="bk-admin-row-actions">
            <Link href="/" className="bk-btn bk-btn--primary" style={{ textDecoration: 'none' }}>
              Back to Home
            </Link>
            <Link
              href="/bookings"
              className="bk-btn bk-btn--secondary"
              style={{ textDecoration: 'none' }}
            >
              My Bookings
            </Link>
            <SignOut />
          </div>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
