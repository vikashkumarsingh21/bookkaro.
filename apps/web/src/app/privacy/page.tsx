import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

export const metadata: Metadata = {
  title: 'Privacy Notice — BOOKKARO',
  description: 'BOOKKARO data handling, consent preferences, and DPDP export/deletion rights.',
};

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader activePath="/privacy" />
      <main className="bk-live" id="main-content">
        <article>
          <h1>Privacy Notice</h1>
          <p>
            BOOKKARO collects only the phone, profile, and booking details required to route your
            request to the chosen verified provider. Optional marketing communications remain off
            until you explicitly enable them.
          </p>
          <p>
            Provider verification documents are stored in private, access-controlled storage and are
            never published publicly. Manage your communication preferences or submit an export or
            deletion request from <Link href="/profile">Profile &amp; privacy</Link>.
          </p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
