import { ReadNotification } from '../../components/ReadNotification';
import { callDomainApi } from '../../lib/api-server';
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

  const token = user ? (await supabase?.auth.getSession())?.data.session?.access_token : undefined;
  const inbox = token
    ? await callDomainApi<{
        notifications: {
          id: string;
          title: string;
          safe_preview: string;
          read_at: string | null;
        }[];
      }>('/notifications', { accessToken: token })
    : null;
  return (
    <div>
      <SiteHeader activePath="/notifications" />

      <main id="main-content" style={{ maxWidth: '960px', margin: '0 auto', padding: '28px 16px' }}>
        <div style={{ marginBottom: '20px' }}>
          <StatusBadge
            tone={user ? 'confirmed' : 'demo'}
            label={user ? 'Authenticated Inbox' : 'Sign in required'}
          />
          <h1 style={{ margin: '10px 0 6px', fontSize: '1.75rem', fontWeight: 800 }}>
            Notifications
          </h1>
          <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
            Updates about your bookings.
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
            <h2 style={{ margin: '0 0 8px', fontSize: '1.125rem' }}>
              Sign in to view notifications
            </h2>
            <p style={{ margin: '0 0 16px', color: 'var(--bk-text-secondary)' }}>
              {config.supabaseConfigured
                ? 'Sign in with Google or email to view your notifications.'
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
            {!inbox?.ok ? (
              <p role="alert">Inbox could not be loaded. Please retry.</p>
            ) : inbox.data.notifications.length === 0 ? (
              <p>No notifications yet.</p>
            ) : (
              inbox.data.notifications.map((n) => (
                <article key={n.id}>
                  <h2>{n.title}</h2>
                  <p>{n.safe_preview}</p>
                  {n.read_at ? <span>Read</span> : <ReadNotification id={n.id} />}
                </article>
              ))
            )}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
