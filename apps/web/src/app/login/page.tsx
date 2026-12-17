import { redirect } from 'next/navigation';
import type { ScopedMembership } from '@bookkaro/contracts';
import CustomerLogin from '../../components/CustomerLogin';
import { callDomainApi } from '../../lib/api-server';
import { sanitizeInternalReturnUrl } from '../../lib/env';
import { getVerifiedAccessToken } from '../../lib/session';

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const token = await getVerifiedAccessToken();
  if (token) {
    const safeNext = sanitizeInternalReturnUrl(next);
    if (safeNext && safeNext !== '/' && !safeNext.startsWith('/login')) {
      redirect(safeNext);
    }
    const me = await callDomainApi<{
      platformRoles: string[];
      memberships: ScopedMembership[];
    }>('/me', { accessToken: token });
    if (me.ok) {
      if (me.data.platformRoles.length > 0) redirect('/admin');
      if (me.data.memberships.some((m) => m.status === 'ACTIVE')) redirect('/provider');
    }
    redirect('/bookings');
  }

  return <CustomerLogin />;
}
