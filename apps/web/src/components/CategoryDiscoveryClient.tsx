'use client';

import { useMemo, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { LaunchCategory } from '@bookkaro/contracts';
import { calculateHotelNights } from '@bookkaro/contracts';
import {
  BusinessCard,
  Button,
  CardSkeleton,
  CounterControl,
  EmptyState,
  InputField,
  SelectField,
  StatusBadge,
} from '@bookkaro/ui';
import { listDemoBusinesses } from '../lib/demo-adapter';
import { loadWebPublicConfig } from '../lib/env';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

export interface CategoryDiscoveryClientProps {
  category: LaunchCategory;
  defaultCity: string;
}

const CATEGORY_META: Record<
  LaunchCategory,
  { path: string; title: string; subtitle: string; queryPlaceholder: string }
> = {
  HOTEL_STAY: {
    path: '/hotels',
    title: 'Hotels in Patna, Bihar',
    subtitle:
      'Compare room types and per-night rates. Requests are tentative until the property confirms every night of your stay.',
    queryPlaceholder: 'e.g. Boring Road, Fraser Road, Queen',
  },
  RESTAURANT_TABLE: {
    path: '/restaurants',
    title: 'Restaurants in Patna, Bihar',
    subtitle:
      'Request a table for lunch or dinner sessions. Meal ordering and delivery are separate from table reservations.',
    queryPlaceholder: 'e.g. Kankarbagh, Courtyard, Bihari',
  },
  SALON_APPOINTMENT: {
    path: '/salon-spa',
    title: 'Salon & Spa in Patna, Bihar',
    subtitle:
      'Browse grooming and wellness services with clear durations and prices. Staff preferences are confirmed by the salon.',
    queryPlaceholder: 'e.g. Haircut, Facial, Kankarbagh',
  },
};

export function CategoryDiscoveryClient({ category, defaultCity }: CategoryDiscoveryClientProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const meta = CATEGORY_META[category];
  const categoryTint =
    category === 'HOTEL_STAY'
      ? 'var(--bk-cat-hotel-tint)'
      : category === 'RESTAURANT_TABLE'
        ? 'var(--bk-cat-restaurant-tint)'
        : 'var(--bk-cat-salon-tint)';
  const categoryAccent =
    category === 'HOTEL_STAY'
      ? 'var(--bk-cat-hotel-accent)'
      : category === 'RESTAURANT_TABLE'
        ? 'var(--bk-cat-restaurant-accent)'
        : 'var(--bk-cat-salon-accent)';

  const [destination, setDestination] = useState(searchParams.get('city') ?? defaultCity);
  const [radiusKm, setRadiusKm] = useState(searchParams.get('radiusKm') ?? '5');
  const [query, setQuery] = useState(searchParams.get('q') ?? '');

  // Hotel filters
  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') ?? '2026-12-18');
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') ?? '2026-12-20');
  const [rooms, setRooms] = useState(Number(searchParams.get('rooms') ?? '1') || 1);
  const [adults, setAdults] = useState(Number(searchParams.get('adults') ?? '2') || 2);
  const [children, setChildren] = useState(Number(searchParams.get('children') ?? '0') || 0);

  // Restaurant filters
  const [restDate, setRestDate] = useState(searchParams.get('date') ?? '2026-12-18');
  const [partySize, setPartySize] = useState(Number(searchParams.get('partySize') ?? '2') || 2);
  const [sessionFilter, setSessionFilter] = useState(searchParams.get('session') ?? 'ALL');

  // Salon filters
  const [salonDate, setSalonDate] = useState(searchParams.get('date') ?? '2026-12-18');
  const [salonTime, setSalonTime] = useState(searchParams.get('time') ?? '11:00');

  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const demoEnabled = loadWebPublicConfig().enableDemoFixtures;

  const hotelNights = calculateHotelNights(checkIn, checkOut);
  const hotelDateError =
    category === 'HOTEL_STAY' && hotelNights <= 0
      ? 'Check-out date must be after check-in date.'
      : undefined;

  const results = useMemo(() => {
    const base = listDemoBusinesses({ category, destination, query });
    if (category === 'RESTAURANT_TABLE' && sessionFilter !== 'ALL') {
      return base.filter((b) =>
        b.category === 'RESTAURANT_TABLE'
          ? b.sessions.some((s) => s.label.toLowerCase().includes(sessionFilter.toLowerCase()))
          : true,
      );
    }
    return base;
  }, [category, destination, query, sessionFilter]);

  function buildPreservedQueryString(): string {
    const params = new URLSearchParams();
    if (destination.trim()) params.set('city', destination.trim());
    if (query.trim()) params.set('q', query.trim());

    if (category === 'HOTEL_STAY') {
      params.set('checkIn', checkIn);
      params.set('checkOut', checkOut);
      params.set('rooms', String(rooms));
      params.set('adults', String(adults));
      params.set('children', String(children));
    } else if (category === 'RESTAURANT_TABLE') {
      params.set('date', restDate);
      params.set('partySize', String(partySize));
      if (sessionFilter !== 'ALL') params.set('session', sessionFilter);
    } else {
      params.set('date', salonDate);
      params.set('time', salonTime);
    }
    return params.toString();
  }

  function handleApplyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const qs = buildPreservedQueryString();
    router.replace(`${meta.path}${qs ? `?${qs}` : ''}`, { scroll: false });
  }

  function handleResetFilters() {
    setDestination(defaultCity);
    setQuery('');
    setSessionFilter('ALL');
    router.replace(meta.path, { scroll: false });
  }

  const preservedQs = buildPreservedQueryString();

  return (
    <div>
      <SiteHeader selectedCity={destination || defaultCity} activePath={meta.path} />

      <main id="main-content" style={{ maxWidth: '1240px', margin: '0 auto', padding: '28px 16px' }}>
        <section
          style={{
            backgroundColor: categoryTint,
            border: '1px solid var(--bk-divider)',
            borderTop: `4px solid ${categoryAccent}`,
            borderRadius: 'var(--bk-radius-md)',
            padding: '22px 24px',
            marginBottom: '20px',
          }}
        >
          <h1
            className="bk-display"
            style={{
              margin: '0 0 6px',
              fontSize: 'clamp(1.625rem, 3vw, 2.25rem)',
              color: 'var(--bk-text)',
            }}
          >
            {meta.title}
          </h1>
          <p style={{ margin: 0, color: 'var(--bk-text-secondary)', maxWidth: '68ch' }}>
            {meta.subtitle}
          </p>
        </section>

        {/* Category Switcher */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
            marginBottom: '20px',
          }}
        >
          <nav aria-label="Launch categories" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Link
              href="/hotels"
              className={`bk-btn ${category === 'HOTEL_STAY' ? 'bk-btn--primary' : 'bk-btn--secondary'}`}
            >
              Hotels
            </Link>
            <Link
              href="/restaurants"
              className={`bk-btn ${category === 'RESTAURANT_TABLE' ? 'bk-btn--primary' : 'bk-btn--secondary'}`}
            >
              Restaurants
            </Link>
            <Link
              href="/salon-spa"
              className={`bk-btn ${category === 'SALON_APPOINTMENT' ? 'bk-btn--primary' : 'bk-btn--secondary'}`}
            >
              Salon &amp; Spa
            </Link>
          </nav>

          {demoEnabled ? (
            <button
              type="button"
              className="bk-btn bk-btn--ghost"
              onClick={() => setIsLoadingPreview((v) => !v)}
              aria-pressed={isLoadingPreview}
            >
              {isLoadingPreview ? 'Hide loading skeleton' : 'Preview loading state'}
            </button>
          ) : null}
        </div>

        {demoEnabled ? (
          <div style={{ marginBottom: '16px' }}>
            <StatusBadge tone="demo" label={`${category} · Demonstration results`} />
          </div>
        ) : null}

        {/* Category-specific search & filter bar */}
        <form
          onSubmit={handleApplyFilters}
          aria-label="Category search and filters"
          style={{
            backgroundColor: 'var(--bk-surface)',
            border: '1px solid var(--bk-divider)',
            borderRadius: 'var(--bk-radius-md)',
            padding: '16px',
            marginBottom: '24px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
            gap: '12px',
            alignItems: 'end',
          }}
        >
          <InputField
            id="disc-destination"
            label="Selected destination"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Patna, Bihar"
          />

          <SelectField
            id="disc-radius"
            label="Search radius"
            value={radiusKm}
            onChange={(e) => setRadiusKm(e.target.value)}
          >
            <option value="5">Within 5 km (default)</option>
            <option value="10">Within 10 km</option>
            <option value="25">Within 25 km</option>
            <option value="50">Within 50 km</option>
          </SelectField>

          <InputField
            id="disc-query"
            label="Filter by name or locality"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={meta.queryPlaceholder}
          />

          {category === 'HOTEL_STAY' ? (
            <>
              <InputField
                id="disc-checkin"
                label="Check-in (local)"
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
              />
              <InputField
                id="disc-checkout"
                label="Check-out (local)"
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                error={hotelDateError}
              />
              <CounterControl
                id="disc-rooms"
                label="Rooms"
                value={rooms}
                min={1}
                max={5}
                onChange={setRooms}
              />
              <CounterControl
                id="disc-adults"
                label="Adults"
                value={adults}
                min={1}
                max={10}
                onChange={setAdults}
              />
              <CounterControl
                id="disc-children"
                label="Children"
                value={children}
                min={0}
                max={6}
                onChange={setChildren}
              />
            </>
          ) : null}

          {category === 'RESTAURANT_TABLE' ? (
            <>
              <InputField
                id="disc-rest-date"
                label="Reservation date"
                type="date"
                value={restDate}
                onChange={(e) => setRestDate(e.target.value)}
              />
              <SelectField
                id="disc-session"
                label="Dining session"
                value={sessionFilter}
                onChange={(e) => setSessionFilter(e.target.value)}
              >
                <option value="ALL">All sessions</option>
                <option value="Lunch">Lunch / Afternoon</option>
                <option value="Dinner">Dinner / Evening</option>
              </SelectField>
              <CounterControl
                id="disc-party"
                label="Party size"
                value={partySize}
                min={1}
                max={16}
                onChange={setPartySize}
              />
            </>
          ) : null}

          {category === 'SALON_APPOINTMENT' ? (
            <>
              <InputField
                id="disc-salon-date"
                label="Appointment date"
                type="date"
                value={salonDate}
                onChange={(e) => setSalonDate(e.target.value)}
              />
              <SelectField
                id="disc-salon-time"
                label="Preferred time (IST)"
                value={salonTime}
                onChange={(e) => setSalonTime(e.target.value)}
              >
                <option value="10:30">10:30 IST</option>
                <option value="11:00">11:00 IST</option>
                <option value="12:30">12:30 IST</option>
                <option value="16:00">16:00 IST</option>
                <option value="18:00">18:00 IST</option>
              </SelectField>
            </>
          ) : null}

          <Button type="submit" variant="primary" style={{ width: '100%' }}>
            Update results
          </Button>
        </form>

        {/* Results / Loading / Empty */}
        {isLoadingPreview ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
              gap: '20px',
            }}
          >
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : results.length > 0 ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
              gap: '20px',
            }}
          >
            {results.map((biz) => (
              <BusinessCard
                key={biz.id}
                business={biz}
                href={`/business/${biz.slug}${preservedQs ? `?${preservedQs}` : ''}`}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No matching businesses in this demo"
            description={`No ${category.toLowerCase()} listings matched "${query || 'your filters'}" in "${destination || defaultCity}".`}
            actionLabel="Reset filters"
            onAction={handleResetFilters}
          />
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
