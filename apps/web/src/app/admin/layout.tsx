import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { callDomainApi } from '../../lib/api-server';
import { loadWebPublicConfig } from '../../lib/env';
import { getVerifiedAccessToken } from '../../lib/session';

export const metadata: Metadata = {
  title: 'Admin Console — BOOKKARO',
  robots: { index: false, follow: false },
};

const ADMIN_ROLES = new Set([
  'ADMIN',
  'SUPER_ADMIN',
  'VERIFICATION_ADMIN',
  'FINANCE_ADMIN',
  'SUPPORT_AGENT',
  'SALES_ONBOARDING',
]);

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!loadWebPublicConfig().enableDemoPreview) {
    const token = await getVerifiedAccessToken();
    if (!token) redirect('/login?next=/admin');

    const me = await callDomainApi<{ platformRoles: string[] }>('/me', {
      accessToken: token,
    });
    if (!me.ok) redirect('/login?next=/admin');

    const hasAdminRole = me.data.platformRoles.some((r) => ADMIN_ROLES.has(r));
    if (!hasAdminRole) {
      redirect('/unauthorized');
    }
  }

  return children;
}
