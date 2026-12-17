import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { LaunchCategory, PublishedOffer } from '@bookkaro/contracts';
import { callDomainApi } from '../../../../lib/api-server';
import { SiteHeader } from '../../../../components/SiteHeader';
import { SiteFooter } from '../../../../components/SiteFooter';
import { LiveBookingForm } from '../../../../components/LiveBookingForm';
import { type SearchValues, single } from '../../../../components/PublishedDiscovery';

function schemaOrgType(category: LaunchCategory): string {
  if (category === 'HOTEL_STAY') return 'Hotel';
  if (category === 'RESTAURANT_TABLE') return 'Restaurant';
  return 'BeautySalon';
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ providerId: string; branchId: string }>;
}): Promise<Metadata> {
  const { providerId, branchId } = await params;
  return {
    title: 'Branch Booking — BOOKKARO',
    alternates: {
      canonical: `/branches/${encodeURIComponent(providerId)}/${encodeURIComponent(branchId)}`,
    },
  };
}

export default async function BranchPage({
  params,
  searchParams,
}: {
  params: Promise<{ providerId: string; branchId: string }>;
  searchParams: Promise<SearchValues>;
}) {
  const { providerId, branchId } = await params;
  const query = await searchParams;
  const result = await callDomainApi<{
    branch: {
      business_name: string;
      provider_ref: string;
      public_contact_phone: string | null;
      verification_scope: { badgeLabel?: string };
      address: { line1?: string; pinCode?: string };
      branch_name: string;
      city: string;
      locality: string;
      timezone: string;
      primary_category: LaunchCategory;
    };
    offers: PublishedOffer[];
    reviewSummary: { label: string };
  }>('/providers/' + encodeURIComponent(providerId) + '/branches/' + encodeURIComponent(branchId));
  if (!result.ok && result.status === 404) notFound();
  if (!result.ok)
    return (
      <>
        <SiteHeader />
        <main className="bk-live">
          <h1>Branch unavailable</h1>
          <p>Refresh to retry.</p>
        </main>
      </>
    );
  const { branch, offers } = result.data;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': schemaOrgType(branch.primary_category),
    name: `${branch.business_name} — ${branch.branch_name}`,
    address: {
      '@type': 'PostalAddress',
      streetAddress: branch.address?.line1 ?? '',
      addressLocality: branch.locality,
      addressRegion: branch.city,
      postalCode: branch.address?.pinCode ?? '',
      addressCountry: 'IN',
    },
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <SiteHeader />
      <main className="bk-live" id="main-content">
        <h1>{branch.business_name}</h1>
        <p>
          {branch.branch_name} · {branch.locality}, {branch.city} · {branch.timezone}
        </p>
        <p>
          {branch.provider_ref} · {result.data.reviewSummary.label}
        </p>
        <p>
          {branch.verification_scope?.badgeLabel} {branch.address?.line1} {branch.address?.pinCode}
        </p>
        {branch.public_contact_phone && <p>Branch contact {branch.public_contact_phone}</p>}
        {offers.length ? (
          <LiveBookingForm
            providerId={providerId}
            branchId={branchId}
            offers={offers}
            destination={branch.city}
            initial={{
              rooms: single(query.rooms),
              children: single(query.children),
              offer: single(query.offer),
              date: single(query.date),
              checkIn: single(query.checkIn),
              checkOut: single(query.checkOut),
              partySize: single(query.partySize),
              time: single(query.time),
            }}
          />
        ) : (
          <p>No offerings are currently open for requests.</p>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
