import type { Metadata } from 'next';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

export const metadata: Metadata = {
  title: 'Terms of Service — BOOKKARO',
  description: 'BOOKKARO marketplace booking and direct-payment pilot terms.',
};

export default function TermsPage() {
  return (
    <>
      <SiteHeader activePath="/terms" />
      <main className="bk-live" id="main-content">
        <article>
          <h1>Terms of Service</h1>
          <p>
            During the Patna direct-pay pilot, customers pay the service provider directly at the
            property or venue. Submitting a booking request creates a tentative REQUESTED state and
            does not reserve inventory until provider acceptance commits CONFIRMED.
          </p>
          <p>
            Cancellation cutoffs, arrival grace periods, and price/policy disclosures are snapshotted
            at request submission and remain binding for that booking unless amended with explicit
            approval.
          </p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
