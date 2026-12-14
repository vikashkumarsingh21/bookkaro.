import Link from 'next/link';
import type { LaunchCategory, PublicSearchResultItem } from '@bookkaro/contracts';
import { callDomainApi } from '../lib/api-server';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

export type SearchValues = Record<string, string | string[] | undefined>;
export function single(value: SearchValues[string]) {
  return typeof value === 'string' ? value : '';
}

export async function PublishedDiscovery({
  category,
  title,
  defaultCity,
  values,
}: {
  category: LaunchCategory;
  title: string;
  defaultCity: string;
  values: SearchValues;
}) {
  const city = single(values.city) || defaultCity;
  const q = single(values.q);
  const params = new URLSearchParams({ category, city, q });
  const result = await callDomainApi<{ items: PublicSearchResultItem[] }>(
    '/search/providers?' + params,
  );
  const selection = new URLSearchParams();
  for (const key of ['date', 'checkIn', 'checkOut', 'partySize', 'time']) {
    const value = single(values[key]);
    if (value) selection.set(key, value);
  }
  return (
    <>
      <SiteHeader selectedCity={city} />
      <main id="main-content" className="bk-live">
        <h1>{title}</h1>
        <form className="bk-live-form">
          <label>
            City or locality
            <input name="city" defaultValue={city} required />
          </label>
          <label>
            Business name
            <input name="q" defaultValue={q} />
          </label>
          {Array.from(selection, ([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <button className="bk-btn bk-btn--primary">Search</button>
        </form>
        {!result.ok ? (
          <p role="alert">Published listings could not be loaded. Please retry.</p>
        ) : result.data.items.length === 0 ? (
          <p>No published branches match this search.</p>
        ) : (
          result.data.items.map((item) => (
            <article key={item.branchId}>
              <h2>
                <Link href={'/branches/' + item.providerId + '/' + item.branchId + '?' + selection}>
                  {item.businessName}
                </Link>
              </h2>
              <p>
                {item.branchName} · {item.locality}, {item.city}
              </p>
              {item.verificationScopeLabel && <p>{item.verificationScopeLabel}</p>}
              <p>{item.reviewSummary.label}</p>
            </article>
          ))
        )}
      </main>
      <SiteFooter />
    </>
  );
}
