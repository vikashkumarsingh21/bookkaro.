import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { CardSkeleton } from '@bookkaro/ui';
import { getDemoBusinessBySlug } from '../../../../lib/demo-adapter';
import { RequestReviewClient } from '../../../../components/RequestReviewClient';

export default async function BusinessRequestPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const business = getDemoBusinessBySlug(slug);

  if (!business) {
    notFound();
  }

  return (
    <Suspense fallback={<div style={{ padding: '32px' }}><CardSkeleton /></div>}>
      <RequestReviewClient business={business} />
    </Suspense>
  );
}
