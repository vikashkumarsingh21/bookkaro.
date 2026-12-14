import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ExportReportKind, ScopedMembership } from '@bookkaro/contracts';
import { callDomainApi } from '../lib/api-server';
import { getVerifiedAccessToken } from '../lib/session';
import { BookingList, type BookingRow } from './BookingList';
import { BookingDecision } from './BookingDecision';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { ProviderRegistration } from './ProviderRegistration';
import { ReportDownload } from './ReportDownload';
import { SignOut } from './SignOut';
import { AdminMfa } from './AdminMfa';

export async function LiveWorkspace({
  kind,
  scope,
}: {
  kind: 'admin' | 'provider';
  scope?: string;
}) {
  const token = await getVerifiedAccessToken();
  if (!token) redirect('/login?next=/' + kind);
  const auth = { accessToken: token };
  const me = await callDomainApi<{
    platformRoles: string[];
    aal: string;
    memberships: ScopedMembership[];
  }>('/me', auth);
  let body: React.ReactNode;
  if (!me.ok) body = <p role="alert">Unable to verify workspace access.</p>;
  else if (kind === 'admin') {
    if (!me.data.platformRoles.length) body = <p>Operations access is required.</p>;
    else if (me.data.aal !== 'aal2') body = <AdminMfa />;
    else {
      const result = await callDomainApi<{
        totalRequests: number;
        acceptedEver: number;
        completedCount: number;
        cancelledCount: number;
        noShowCount: number;
      }>('/ops/analytics/metrics', auth);
      const roles = me.data.platformRoles;
      const kinds: ExportReportKind[] = ['BOOKING_OPERATIONS'];
      if (roles.some((role) => ['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(role)))
        kinds.push('FINANCE_SUMMARY');
      if (roles.some((role) => ['SALES_ONBOARDING', 'SUPER_ADMIN'].includes(role)))
        kinds.push('CRM_LEADS');
      if (
        roles.some((role) =>
          ['SUPPORT_AGENT', 'VERIFICATION_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'].includes(role),
        )
      )
        kinds.push('AUDIT_LOG');
      body = result.ok ? (
        <>
          <dl>
            {Object.entries({
              Requests: result.data.totalRequests,
              Accepted: result.data.acceptedEver,
              Completed: result.data.completedCount,
              Cancelled: result.data.cancelledCount,
              'No shows': result.data.noShowCount,
            }).map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <ReportDownload kinds={kinds} />
        </>
      ) : (
        <p role="alert">{result.error.message}</p>
      );
    }
  } else {
    const memberships = me.data.memberships.filter(
      (m) => m.status === 'ACTIVE' && (m.role === 'PROVIDER_OWNER' || m.role === 'BRANCH_MANAGER'),
    );
    const current = memberships.find((m) => m.id === scope) ?? memberships[0];
    if (!current)
      body = me.data.memberships.length ? (
        <p>An active owner or branch manager membership is required to manage bookings.</p>
      ) : (
        <ProviderRegistration />
      );
    else {
      const params = new URLSearchParams({ providerId: current.providerId });
      if (current.branchId) params.set('branchId', current.branchId);
      const result = await callDomainApi<{ bookings: BookingRow[] }>('/bookings?' + params, auth);
      body = (
        <>
          <nav aria-label="Provider memberships">
            {memberships.map((m) => (
              <p key={m.id}>
                <Link href={'/provider?scope=' + m.id}>
                  {m.role.replaceAll('_', ' ')} · {m.branchId ?? m.providerId}
                </Link>
              </p>
            ))}
          </nav>
          <ReportDownload
            key={current.id}
            providerId={current.providerId}
            branchId={current.branchId}
            kinds={
              current.role === 'PROVIDER_OWNER' && !current.branchId
                ? ['BOOKING_OPERATIONS', 'FINANCE_SUMMARY']
                : ['BOOKING_OPERATIONS']
            }
          />
          {result.ok ? (
            <BookingList
              rows={result.data.bookings}
              actions={(row) =>
                row.state === 'REQUESTED' && <BookingDecision id={row.id} version={row.version} />
              }
            />
          ) : (
            <p role="alert">{result.error.message}</p>
          )}
        </>
      );
    }
  }
  return (
    <>
      <SiteHeader activePath={'/' + kind} />
      <main className="bk-live" id="main-content">
        <h1>{kind === 'admin' ? 'Operations overview' : 'Provider bookings'}</h1>
        {body}
        <SignOut />
      </main>
      <SiteFooter />
    </>
  );
}
