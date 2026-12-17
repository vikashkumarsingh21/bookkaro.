import { redirect } from 'next/navigation';
import { getVerifiedAccessToken } from '../../lib/session';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';
import { ProfilePrivacyClient } from '../../components/ProfilePrivacyClient';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const token = await getVerifiedAccessToken();
  if (!token) redirect('/login?next=/profile');

  return (
    <>
      <SiteHeader activePath="/profile" />
      <main id="main-content">
        <ProfilePrivacyClient />
      </main>
      <SiteFooter />
    </>
  );
}
