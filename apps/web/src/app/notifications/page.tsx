import Link from 'next/link';
import { StatusBadge } from '@bookkaro/ui';
import { loadWebPublicConfig } from '../../lib/env';
import { createSupabaseServerClient } from '../../lib/supabase/server';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

export const dynamic = 'force-dynamic';

export default async function NotificationsPage() {
  const config = loadWebPublicConfig();
  const supabase = await createSupabaseServerClient();
  const userRes = supabase ? await supabase.auth.getUser() : null;
  const user = userRes?.data.user ?? null;

  return (
    <div>
      <SiteHeader activePath="/notifications" />

      <main id="main-content" style={{ maxWidth: '960px', margin: '0 auto', padding: '28px 16px' }}>
        <div style={{ marginBottom: '20px' }}>
          <StatusBadge
            tone={user ? 'confirmed' : 'demo'}
            label={user ? 'Authenticated Inbox' : 'Sign In Required in Production'}
          />
          <h1 style={{ margin: '10px 0 6px', fontSize: '1.75rem', fontWeight: 800 }}>
            Notifications
          </h1>
          <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
            In-app updates are generated from committed domain events via{' '}
            <code>/v1/notifications</code>. Marking a notification read never alters booking state
            or final-bill approvals.
          </p>
        </div>

        {!user ? (
          <div
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '24px',
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '1.125rem' }}>Sign in to view notifications</h2>
            <p style={{ margin: '0 0 16px', color: 'var(--bk-text-secondary)' }}>
              {config.supabaseConfigured
                ? 'Authenticate with your mobile number to view your in-app notifications.'
                : 'Supabase Auth is not configured in this local environment.'}
            </p>
            <Link href="/login?next=/notifications" className="bk-btn bk-btn--primary">
              Sign in
            </Link>
          </div>
        ) : (
          <div
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '24px',
            }}
          >
            <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
              No unread notifications.
            </p>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
