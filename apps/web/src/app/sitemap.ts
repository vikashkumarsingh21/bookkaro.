import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
    (process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : null);
  if (!baseUrl) return [];
  return [
    { url: `${baseUrl}/`, changeFrequency: 'daily', priority: 1.0 },
    { url: `${baseUrl}/hotels`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/restaurants`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/salon-spa`, changeFrequency: 'daily', priority: 0.9 },
  ];
}
