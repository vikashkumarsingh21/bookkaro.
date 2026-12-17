import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const isProdSite =
    process.env.NODE_ENV === 'production' && process.env.APP_ENV === 'production';

  if (!isProdSite) {
    return {
      rules: {
        userAgent: '*',
        disallow: '/',
      },
    };
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/hotels', '/restaurants', '/salon-spa', '/branches/', '/about', '/contact', '/privacy', '/terms'],
        disallow: [
          '/provider',
          '/admin',
          '/login',
          '/portal-login',
          '/activate',
          '/bookings',
          '/notifications',
          '/profile',
          '/api',
        ],
      },
    ],
  };
}
