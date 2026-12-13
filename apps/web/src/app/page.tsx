import { listDemoBusinesses } from '../lib/demo-adapter';
import { loadWebPublicConfig } from '../lib/env';
import { HomeExperience } from '../components/HomeExperience';

export default function HomePage() {
  const config = loadWebPublicConfig();
  const featured = [
    ...listDemoBusinesses({ category: 'HOTEL_STAY', destination: config.defaultCity }).slice(0, 1),
    ...listDemoBusinesses({ category: 'RESTAURANT_TABLE', destination: config.defaultCity }).slice(0, 1),
    ...listDemoBusinesses({ category: 'SALON_APPOINTMENT', destination: config.defaultCity }).slice(0, 1),
  ];

  return (
    <HomeExperience
      defaultCity={config.defaultCity}
      demoEnabled={config.enableDemoFixtures}
      featuredBusinesses={featured}
    />
  );
}
