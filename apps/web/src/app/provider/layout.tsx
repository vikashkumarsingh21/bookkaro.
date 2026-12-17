import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { ScopedMembership } from '@bookkaro/contracts';
import { callDomainApi } from '../../lib/api-server';
import { loadWebPublicConfig } from '../../lib/env';
import { getVerifiedAccessToken } from '../../lib/session';

export const metadata: Metadata = {
  title: 'Provider Workspace — BOOKKARO',
  robots: { index: false, follow: false },
};

const PROVIDER_ROLES = new Set(['PROVIDER_OWNER', 'BRANCH_MANAGER', 'SERVICE_STAFF']);

export default async function ProviderLayout({ children }: { children: React.ReactNode }) {
  if (!loadWebPublicConfig().enableDemoPreview) {
    const token = await getVerifiedAccessToken();
    if (!token) redirect('/login?next=/provider');

    const me = await callDomainApi<{ memberships: ScopedMembership[] }>('/me', {
      accessToken: token,
    });
    if (!me.ok) redirect('/login?next=/provider');

    const hasProviderRole = me.data.memberships.some(
      (m) => m.status === 'ACTIVE' && PROVIDER_ROLES.has(m.role),
    );
    if (!hasProviderRole) {
      redirect('/unauthorized');
    }
  }

  return children;
}
