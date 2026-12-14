import { PublishedDiscovery, type SearchValues } from '../../components/PublishedDiscovery';
import { Suspense } from 'react';
import { CardSkeleton } from '@bookkaro/ui';
import { loadWebPublicConfig } from '../../lib/env';
import { CategoryDiscoveryClient } from '../../components/CategoryDiscoveryClient';

export default async function HotelsPage({
  searchParams,
}: {
  searchParams: Promise<SearchValues>;
}) {
  const config = loadWebPublicConfig();
  if (!config.enableDemoFixtures)
    return (
      <PublishedDiscovery
        category="HOTEL_STAY"
        title="Hotels"
        defaultCity={config.defaultCity}
        values={await searchParams}
      />
    );
  return (
    <Suspense
      fallback={
        <div style={{ padding: '32px' }}>
          <CardSkeleton />
        </div>
      }
    >
      <CategoryDiscoveryClient category="HOTEL_STAY" defaultCity={config.defaultCity} />
    </Suspense>
  );
}
