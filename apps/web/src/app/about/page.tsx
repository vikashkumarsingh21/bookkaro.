import type { Metadata } from 'next';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

export const metadata: Metadata = {
  title: 'About — BOOKKARO',
  description: 'About BOOKKARO local-service discovery and request-to-confirm bookings in Patna, Bihar.',
};

export default function AboutPage() {
  return (
    <>
      <SiteHeader activePath="/about" />
      <main className="bk-live" id="main-content">
        <article>
          <h1>About BOOKKARO</h1>
          <p>
            BOOKKARO is a multi-sided local-service marketplace launching in Patna, Bihar for Hotels,
            Restaurants, and Salon &amp; Spa bookings.
          </p>
          <p>
            Every booking begins as a tentative request and becomes Confirmed only after the verified
            provider commits category-appropriate inventory (all stay nights, one fitting physical
            table, or one eligible staff interval).
          </p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
