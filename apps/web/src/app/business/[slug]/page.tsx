import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { CardSkeleton } from '@bookkaro/ui';
import { getDemoBusinessBySlug } from '../../../lib/demo-adapter';
import { BusinessDetailView } from '../../../components/BusinessDetailView';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const business = getDemoBusinessBySlug(slug);
  if (!business) {
    return { title: 'Business not found — BOOKKARO', robots: { index: false, follow: false } };
  }

  return {
    title: `${business.name} (${business.locality}, ${business.city}) — BOOKKARO`,
    description: business.shortDescription,
    alternates: { canonical: `/business/${business.slug}` },
    openGraph: {
      title: `${business.name} — BOOKKARO`,
      description: business.shortDescription,
      type: 'website',
    },
  };
}

export default async function BusinessDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const business = getDemoBusinessBySlug(slug);

  if (!business) {
    notFound();
  }

  const schemaType =
    business.category === 'HOTEL_STAY'
      ? 'Hotel'
      : business.category === 'RESTAURANT_TABLE'
        ? 'Restaurant'
        : 'BeautySalon';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': schemaType,
    name: business.name,
    address: {
      '@type': 'PostalAddress',
      streetAddress: business.addressLine,
      addressLocality: business.locality,
      addressRegion: 'Bihar',
      addressCountry: 'IN',
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Suspense fallback={<div style={{ padding: '32px' }}><CardSkeleton /></div>}>
        <BusinessDetailView business={business} />
      </Suspense>
    </>
  );
}
