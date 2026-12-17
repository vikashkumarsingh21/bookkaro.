import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

export const metadata: Metadata = {
  title: 'Contact — BOOKKARO',
  description: 'Contact BOOKKARO support and partner onboarding in Patna, Bihar.',
};

export default function ContactPage() {
  return (
    <>
      <SiteHeader activePath="/contact" />
      <main className="bk-live" id="main-content">
        <article>
          <h1>Contact &amp; Support</h1>
          <p>
            For booking issues, cancellation questions, or provider disputes, sign in and open a
            trackable support case directly from <Link href="/bookings">My bookings</Link>.
          </p>
          <p>
            Prospective partner businesses in Patna, Bihar can apply through the{' '}
            <Link href="/provider">Provider workspace</Link>.
          </p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
