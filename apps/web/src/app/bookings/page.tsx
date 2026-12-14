import { WithdrawRequest } from '../../components/WithdrawRequest';
import { SignOut } from '../../components/SignOut';
import { BookingList, type BookingRow } from '../../components/BookingList';
import { callDomainApi } from '../../lib/api-server';
import Link from 'next/link';
import { formatInrFromPaise } from '@bookkaro/contracts';
import { StatusBadge } from '@bookkaro/ui';
import { DEMO_CUSTOMER_HISTORY } from '../../data/demo-businesses';
import { loadWebPublicConfig } from '../../lib/env';
import { createSupabaseServerClient } from '../../lib/supabase/server';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

export const dynamic = 'force-dynamic';

export default async function CustomerBookingsPage() {
  const config = loadWebPublicConfig();
  const supabase = await createSupabaseServerClient();
  const userResult = supabase ? await supabase.auth.getUser() : null;
  const verifiedUser = userResult?.data.user ?? null;

  const token = verifiedUser
    ? (await supabase?.auth.getSession())?.data.session?.access_token
    : undefined;
  const history = token
    ? await callDomainApi<{ bookings: BookingRow[] }>('/bookings', { accessToken: token })
    : null;
  return (
    <div>
      <SiteHeader activePath="/bookings" />

      <main
        id="main-content"
        style={{ maxWidth: '1040px', margin: '0 auto', padding: '28px 16px' }}
      >
        <div style={{ marginBottom: '20px' }}>
          <StatusBadge
            tone={verifiedUser ? 'confirmed' : 'demo'}
            label={
              verifiedUser
                ? `Authenticated (${verifiedUser.phone ?? verifiedUser.id.slice(0, 8)})`
                : 'Sign in required'
            }
          />
          <h1 style={{ margin: '10px 0 6px', fontSize: '1.75rem', fontWeight: 800 }}>
            My bookings
          </h1>
          <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
            {verifiedUser
              ? 'Your most recent requests and provider decisions.'
              : 'Sign in to see your booking requests and provider decisions.'}
          </p>
        </div>

        {!verifiedUser && !config.enableDemoFixtures ? (
          <div
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '24px',
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '1.125rem' }}>Sign in required</h2>
            <p style={{ margin: '0 0 16px', color: 'var(--bk-text-secondary)' }}>
              Sign in with Google or email to view your booking history.
            </p>
            <Link href="/login?next=/bookings" className="bk-btn bk-btn--primary">
              Sign in
            </Link>
          </div>
        ) : verifiedUser ? (
          <div className="bk-live">
            <SignOut />
            {history?.ok ? (
              <BookingList
                rows={history.data.bookings}
                actions={(row) =>
                  row.state === 'REQUESTED' && <WithdrawRequest id={row.id} version={row.version} />
                }
              />
            ) : (
              <p role="alert">Booking history could not be loaded. Please retry.</p>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '14px' }}>
            {DEMO_CUSTOMER_HISTORY.map((item) => (
              <article
                key={item.demoReference}
                style={{
                  backgroundColor: 'var(--bk-surface)',
                  border: '1px solid var(--bk-divider)',
                  borderRadius: 'var(--bk-radius-md)',
                  padding: '18px 20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '16px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div
                    style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}
                  >
                    <StatusBadge
                      tone={
                        item.status === 'REQUESTED'
                          ? 'requested'
                          : item.status === 'CONFIRMED'
                            ? 'confirmed'
                            : 'demo'
                      }
                      label={item.statusLabel}
                    />
                    <span style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                      {item.demoReference} · {item.category}
                    </span>
                  </div>
                  <h2 style={{ margin: '0 0 4px', fontSize: '1.125rem' }}>{item.businessName}</h2>
                  <p
                    style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--bk-text-secondary)' }}
                  >
                    {item.locality} · {item.scheduleSummary}
                  </p>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, fontSize: '1.0625rem' }}>
                    {item.amount.amountMinor === 0
                      ? 'No booking fee'
                      : formatInrFromPaise(item.amount.amountMinor)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--bk-text-secondary)' }}>
                    Pay at provider (Demo)
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
