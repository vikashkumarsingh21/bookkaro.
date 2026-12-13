import { Suspense } from 'react';
import { CardSkeleton } from '@bookkaro/ui';
import { loadWebPublicConfig } from '../../lib/env';
import { CategoryDiscoveryClient } from '../../components/CategoryDiscoveryClient';

export default function RestaurantsPage() {
  const config = loadWebPublicConfig();
  return (
    <Suspense fallback={<div style={{ padding: '32px' }}><CardSkeleton /></div>}>
      <CategoryDiscoveryClient category="RESTAURANT_TABLE" defaultCity={config.defaultCity} />
    </Suspense>
  );
}
