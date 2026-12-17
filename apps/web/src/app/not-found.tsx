import Link from 'next/link';
import { StatusBadge } from '@bookkaro/ui';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main
        id="main-content"
        style={{
          maxWidth: '40rem',
          margin: '48px auto',
          padding: '0 16px',
        }}
      >
        <article
          style={{
            backgroundColor: 'var(--bk-surface)',
            border: '1px solid var(--bk-divider)',
            borderRadius: 'var(--bk-radius-md)',
            padding: '24px',
            display: 'grid',
            gap: '12px',
          }}
        >
          <div>
            <StatusBadge tone="requested" label="404 · Page Not Found" />
          </div>
          <h1 style={{ margin: 0 }}>We couldn&apos;t find that page</h1>
          <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
            The listing or route you requested may have moved or is no longer available.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <Link
              href="/"
              className="bk-btn bk-btn--primary"
              style={{ minHeight: '44px', textDecoration: 'none' }}
            >
              Go to Home
            </Link>
            <Link
              href="/hotels"
              className="bk-btn bk-btn--secondary"
              style={{ minHeight: '44px', textDecoration: 'none' }}
            >
              Browse Patna Listings
            </Link>
          </div>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
