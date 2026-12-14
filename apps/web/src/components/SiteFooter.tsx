import Link from 'next/link';
import { DEFAULT_PLANNING_CITY } from '@bookkaro/contracts';

export function SiteFooter() {
  return (
    <footer
      style={{
        borderTop: '1px solid var(--bk-divider)',
        backgroundColor: 'var(--bk-surface)',
        padding: '40px 16px 32px',
        marginTop: '64px',
      }}
    >
      <div
        style={{
          maxWidth: '1240px',
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
          gap: '28px',
          fontSize: '0.875rem',
          color: 'var(--bk-text-secondary)',
        }}
      >
        <div>
          <strong
            style={{
              display: 'block',
              color: 'var(--bk-primary)',
              fontSize: '1.125rem',
              letterSpacing: '0.04em',
            }}
          >
            BOOKKARO
          </strong>
          <p style={{ margin: '10px 0 0', lineHeight: 1.6 }}>
            Curated local discovery and request-to-confirm bookings across{' '}
            {DEFAULT_PLANNING_CITY}. Pay directly at the venue during the launch pilot.
          </p>
        </div>

        <div>
          <strong style={{ display: 'block', color: 'var(--bk-text)', marginBottom: '10px' }}>
            Explore categories
          </strong>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
            <li>
              <Link href="/hotels" style={{ color: 'var(--bk-primary)', textDecoration: 'none', fontWeight: 600 }}>
                Hotels &amp; Stays
              </Link>
            </li>
            <li>
              <Link
                href="/restaurants"
                style={{ color: 'var(--bk-primary)', textDecoration: 'none', fontWeight: 600 }}
              >
                Restaurants &amp; Dining
              </Link>
            </li>
            <li>
              <Link
                href="/salon-spa"
                style={{ color: 'var(--bk-primary)', textDecoration: 'none', fontWeight: 600 }}
              >
                Salon &amp; Spa
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <strong style={{ display: 'block', color: 'var(--bk-text)', marginBottom: '10px' }}>
            Customer account
          </strong>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
            <li>
              <Link href="/login" style={{ color: 'var(--bk-primary)', textDecoration: 'none' }}>
                Sign in with Google or email
              </Link>
            </li>
            <li>
              <Link href="/bookings" style={{ color: 'var(--bk-primary)', textDecoration: 'none' }}>
                My bookings &amp; history
              </Link>
            </li>
            <li>
              <Link href="/notifications" style={{ color: 'var(--bk-primary)', textDecoration: 'none' }}>
                Notification inbox
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <strong style={{ display: 'block', color: 'var(--bk-text)', marginBottom: '10px' }}>
            Partners &amp; governance
          </strong>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
            <li>
              <Link href="/provider" style={{ color: 'var(--bk-primary)', textDecoration: 'none' }}>
                Provider workspace
              </Link>
            </li>
            <li>
              <Link href="/admin" style={{ color: 'var(--bk-primary)', textDecoration: 'none' }}>
                Operations console
              </Link>
            </li>
            <li>
              <Link href="/#how-it-works" style={{ color: 'var(--bk-text-secondary)', textDecoration: 'none' }}>
                How booking confirmation works
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div
        style={{
          maxWidth: '1240px',
          margin: '28px auto 0',
          paddingTop: '18px',
          borderTop: '1px solid var(--bk-divider)',
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          fontSize: '0.8125rem',
          color: 'var(--bk-text-secondary)',
        }}
      >
        <span>BOOKKARO Marketplace · Patna, Bihar, India</span>
        <span>Built by Axivon Technologies · Direct-to-provider pilot</span>
      </div>
    </footer>
  );
}
