import { Suspense } from 'react';
import { CardSkeleton } from '@bookkaro/ui';
import { loadWebPublicConfig } from '../../lib/env';
import { CategoryDiscoveryClient } from '../../components/CategoryDiscoveryClient';

export default function HotelsPage() {
  const config = loadWebPublicConfig();
  return (
    <Suspense fallback={<div style={{ padding: '32px' }}><CardSkeleton /></div>}>
      <CategoryDiscoveryClient category="HOTEL_STAY" defaultCity={config.defaultCity} />
    </Suspense>
  );
}
