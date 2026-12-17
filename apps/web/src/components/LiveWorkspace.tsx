import { redirect } from 'next/navigation';
import type { ScopedMembership } from '@bookkaro/contracts';
import { callDomainApi } from '../lib/api-server';
import { getVerifiedAccessToken } from '../lib/session';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { ProviderRegistration } from './ProviderRegistration';
import { SignOut } from './SignOut';
import { AdminMfa } from './AdminMfa';
import { AdminConsoleShell } from './admin/AdminConsoleShell';
import { ProviderConsoleShell } from './provider/ProviderConsoleShell';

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
      return (
        <>
          <SiteHeader activePath="/admin" />
          <main id="main-content">
            <AdminConsoleShell platformRoles={me.data.platformRoles} aal={me.data.aal} />
          </main>
          <SiteFooter />
        </>
      );
    }
  } else {
    const memberships = me.data.memberships.filter(
      (m) =>
        m.status === 'ACTIVE' &&
        (m.role === 'PROVIDER_OWNER' || m.role === 'BRANCH_MANAGER' || m.role === 'SERVICE_STAFF'),
    );
    const current = memberships.find((m) => m.id === scope) ?? memberships[0];
    if (!current)
      body = me.data.memberships.length ? (
        <p>An active provider membership is required to access the Provider Portal.</p>
      ) : (
        <ProviderRegistration />
      );
    else {
      const [provRes, brRes] = await Promise.all([
        callDomainApi<{
          provider: {
            primary_category?: string;
            status?: string;
            verification_status?: string;
            rejection_reason?: string | null;
          };
        }>(`/providers/${current.providerId}`, auth),
        current.branchId
          ? Promise.resolve(null)
          : callDomainApi<{ branches: Array<{ id: string }> }>(
              `/providers/${current.providerId}/branches`,
              auth,
            ),
      ]);
      const rawCat = provRes.ok ? provRes.data.provider.primary_category : undefined;
      const primaryCategory =
        rawCat === 'HOTEL_STAY' || rawCat === 'RESTAURANT_TABLE' || rawCat === 'SALON_APPOINTMENT'
          ? rawCat
          : 'SALON_APPOINTMENT';
      const providerStatus = (provRes.ok ? provRes.data.provider.status : undefined) ?? 'DRAFT';
      const verificationStatus =
        (provRes.ok ? provRes.data.provider.verification_status : undefined) ?? 'NOT_SUBMITTED';
      const rejectionReason = provRes.ok ? provRes.data.provider.rejection_reason ?? null : null;
      const resolvedCurrent =
        !current.branchId && brRes?.ok && brRes.data.branches[0]
          ? { ...current, branchId: brRes.data.branches[0].id }
          : current;
      return (
        <>
          <SiteHeader activePath="/provider" />
          <main id="main-content">
            <ProviderConsoleShell
              memberships={memberships}
              current={resolvedCurrent}
              primaryCategory={primaryCategory}
              providerStatus={providerStatus}
              verificationStatus={verificationStatus}
              rejectionReason={rejectionReason}
            />
          </main>
          <SiteFooter />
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
