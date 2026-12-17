import type { MetadataRoute } from 'next';

interface SearchResultEntry {
  providerId: string;
  branchId: string;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
    (process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : null);
  if (!baseUrl) return [];

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, changeFrequency: 'daily', priority: 1.0 },
    { url: `${baseUrl}/hotels`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/restaurants`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/salon-spa`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/about`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/contact`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/privacy`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${baseUrl}/terms`, changeFrequency: 'monthly', priority: 0.4 },
  ];

  const apiBase = (
    process.env.API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    ''
  ).replace(/\/$/, '');
  if (!apiBase) return staticRoutes;

  try {
    const res = await fetch(`${apiBase}/search/providers?limit=50`, {
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 300 },
    });
    if (!res.ok) return staticRoutes;
    const data = (await res.json()) as { results?: SearchResultEntry[] };
    const branchRoutes: MetadataRoute.Sitemap = (data.results ?? []).map((item) => ({
      url: `${baseUrl}/branches/${encodeURIComponent(item.providerId)}/${encodeURIComponent(item.branchId)}`,
      changeFrequency: 'daily',
      priority: 0.8,
    }));
    return [...staticRoutes, ...branchRoutes];
  } catch {
    return staticRoutes;
  }
}
