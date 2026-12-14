'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { DemoBusiness, LaunchCategory } from '@bookkaro/contracts';
import {
  Button,
  BusinessCard,
  EmptyState,
  InputField,
  SelectField,
  StatusBadge,
} from '@bookkaro/ui';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

export interface HomeExperienceProps {
  defaultCity: string;
  demoEnabled: boolean;
  featuredBusinesses: readonly DemoBusiness[];
}

export function HomeExperience({
  defaultCity,
  demoEnabled,
  featuredBusinesses,
}: HomeExperienceProps) {
  const router = useRouter();
  const [category, setCategory] = useState<LaunchCategory>('HOTEL_STAY');
  const [destination, setDestination] = useState(defaultCity);
  const [query, setQuery] = useState('');
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [partySize, setPartySize] = useState('2');
  const [salonDate, setSalonDate] = useState('');

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (destination.trim()) params.set('city', destination.trim());
    if (query.trim()) params.set('q', query.trim());

    if (category === 'HOTEL_STAY') {
      params.set('checkIn', checkIn);
      params.set('checkOut', checkOut);
      router.push(`/hotels?${params.toString()}`);
      return;
    }

    if (category === 'RESTAURANT_TABLE') {
      params.set('date', salonDate);
      params.set('partySize', partySize);
      router.push(`/restaurants?${params.toString()}`);
      return;
    }

    params.set('date', salonDate);
    router.push(`/salon-spa?${params.toString()}`);
  }

  function handleUseDeviceLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationNotice(
        'Device geolocation is unavailable here. Your manual city/locality selection remains active.',
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      () => {
        setLocationNotice(
          `Device location permission granted, but your chosen destination (${destination || defaultCity}) stays authoritative until you change it.`,
        );
      },
      () => {
        setLocationNotice(
          `Location permission denied. You can continue searching manually in ${destination || defaultCity} or enter any locality/PIN.`,
        );
      },
      { timeout: 5000 },
    );
  }

  const activeCategoryMeta =
    category === 'HOTEL_STAY'
      ? { label: 'Hotels', accent: 'var(--bk-cat-hotel-accent)', cta: 'Search hotels' }
      : category === 'RESTAURANT_TABLE'
        ? { label: 'Restaurants', accent: 'var(--bk-cat-restaurant-accent)', cta: 'Find tables' }
        : { label: 'Salon & Spa', accent: 'var(--bk-cat-salon-accent)', cta: 'Explore salons' };

  return (
    <div id="top">
      <SiteHeader selectedCity={destination || defaultCity} activePath="/" />

      <main id="main-content">
        {/* Editorial Hero */}
        <section
          aria-labelledby="hero-heading"
          style={{
            backgroundColor: 'var(--bk-canvas)',
            borderBottom: '1px solid var(--bk-divider)',
          }}
        >
          <div
            style={{
              maxWidth: '1240px',
              margin: '0 auto',
              padding: '36px 16px 44px',
              display: 'grid',
              gap: '32px',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
                gap: '32px',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'grid', gap: '16px' }}>
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
                >
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: 'var(--bk-primary)',
                      backgroundColor: 'var(--bk-sage)',
                      padding: '5px 10px',
                      borderRadius: 'var(--bk-radius-sm)',
                    }}
                  >
                    {destination || defaultCity} · Launch Pilot
                  </span>
                  {demoEnabled ? (
                    <StatusBadge tone="demo" label="Development preview · Demo listings" />
                  ) : null}
                </div>

                <h1
                  id="hero-heading"
                  className="bk-display"
                  style={{
                    margin: 0,
                    fontSize: 'clamp(2.125rem, 4.2vw, 3.25rem)',
                    lineHeight: 1.08,
                    color: 'var(--bk-text)',
                  }}
                >
                  Find the right place. Make every booking easier.
                </h1>

                <p
                  style={{
                    margin: 0,
                    fontSize: '1.0625rem',
                    lineHeight: 1.6,
                    color: 'var(--bk-text-secondary)',
                    maxWidth: '52ch',
                  }}
                >
                  Explore hotels, reserve restaurant tables, and book salon appointments—all in one
                  place. Send a booking request directly to local providers and pay at the venue.
                </p>

                <div
                  style={{
                    display: 'flex',
                    gap: '16px',
                    flexWrap: 'wrap',
                    paddingTop: '4px',
                    fontSize: '0.875rem',
                    color: 'var(--bk-text)',
                  }}
                >
                  <span>
                    <strong style={{ color: 'var(--bk-primary)' }}>1.</strong> Transparent price
                    basis
                  </span>
                  <span>
                    <strong style={{ color: 'var(--bk-primary)' }}>2.</strong> Honest
                    request-to-confirm flow
                  </span>
                </div>
              </div>

              {/* Curated 3-photo editorial collage */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.25fr 1fr',
                  gap: '12px',
                  alignItems: 'stretch',
                }}
              >
                <div
                  style={{
                    borderRadius: 'var(--bk-radius-md)',
                    overflow: 'hidden',
                    border: '1px solid var(--bk-divider)',
                    backgroundColor: 'var(--bk-surface)',
                    minHeight: '260px',
                  }}
                >
                  <img
                    src="/images/hotel-room.jpg"
                    alt="Warm, sunlit boutique hotel room in Patna"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
                <div style={{ display: 'grid', gap: '12px' }}>
                  <div
                    style={{
                      borderRadius: 'var(--bk-radius-md)',
                      overflow: 'hidden',
                      border: '1px solid var(--bk-divider)',
                      backgroundColor: 'var(--bk-surface)',
                      aspectRatio: '4 / 3',
                    }}
                  >
                    <img
                      src="/images/restaurant-dining.jpg"
                      alt="Warm restaurant dining table setting"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  </div>
                  <div
                    style={{
                      borderRadius: 'var(--bk-radius-md)',
                      overflow: 'hidden',
                      border: '1px solid var(--bk-divider)',
                      backgroundColor: 'var(--bk-surface)',
                      aspectRatio: '4 / 3',
                    }}
                  >
                    <img
                      src="/images/spa-wellness.jpg"
                      alt="Calm salon and spa wellness suite"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Category-Aware Search Surface */}
            <form
              onSubmit={handleSearchSubmit}
              aria-label="Search local services"
              style={{
                backgroundColor: 'var(--bk-surface)',
                border: '1px solid var(--bk-divider)',
                borderTop: `4px solid ${activeCategoryMeta.accent}`,
                borderRadius: 'var(--bk-radius-md)',
                padding: '20px',
                boxShadow: 'var(--bk-shadow-layer)',
                display: 'grid',
                gap: '16px',
              }}
            >
              <div
                role="tablist"
                aria-label="Choose booking category"
                style={{
                  display: 'flex',
                  gap: '8px',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {(
                    [
                      ['HOTEL_STAY', 'Hotels'],
                      ['RESTAURANT_TABLE', 'Restaurants'],
                      ['SALON_APPOINTMENT', 'Salon & Spa'],
                    ] as const
                  ).map(([catId, label]) => {
                    const active = category === catId;
                    return (
                      <Button
                        key={catId}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        variant={active ? 'primary' : 'secondary'}
                        onClick={() => setCategory(catId)}
                      >
                        {label}
                      </Button>
                    );
                  })}
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleUseDeviceLocation}
                  style={{ fontSize: '0.875rem' }}
                >
                  Use device location
                </Button>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
                  gap: '12px',
                  alignItems: 'end',
                }}
              >
                <InputField
                  id="home-destination"
                  label="Destination city or locality"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Patna, Bihar"
                />

                {category === 'HOTEL_STAY' ? (
                  <>
                    <InputField
                      id="home-checkin"
                      label="Check-in date"
                      type="date"
                      value={checkIn}
                      onChange={(e) => setCheckIn(e.target.value)}
                    />
                    <InputField
                      id="home-checkout"
                      label="Check-out date"
                      type="date"
                      value={checkOut}
                      onChange={(e) => setCheckOut(e.target.value)}
                    />
                  </>
                ) : category === 'RESTAURANT_TABLE' ? (
                  <>
                    <InputField
                      id="home-res-date"
                      label="Reservation date"
                      type="date"
                      value={salonDate}
                      onChange={(e) => setSalonDate(e.target.value)}
                    />
                    <SelectField
                      id="home-party-size"
                      label="Party size"
                      value={partySize}
                      onChange={(e) => setPartySize(e.target.value)}
                    >
                      <option value="2">2 guests</option>
                      <option value="4">4 guests</option>
                      <option value="6">6 guests</option>
                      <option value="8">8 guests</option>
                    </SelectField>
                  </>
                ) : (
                  <>
                    <InputField
                      id="home-salon-date"
                      label="Preferred date"
                      type="date"
                      value={salonDate}
                      onChange={(e) => setSalonDate(e.target.value)}
                    />
                    <InputField
                      id="home-salon-query"
                      label="Service or treatment"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Haircut, spa, grooming"
                    />
                  </>
                )}

                <Button type="submit" variant="primary" style={{ width: '100%' }}>
                  {activeCategoryMeta.cta}
                </Button>
              </div>

              {locationNotice ? (
                <p
                  role="status"
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    color: 'var(--bk-text-secondary)',
                  }}
                >
                  {locationNotice}
                </p>
              ) : null}
            </form>
          </div>
        </section>

        {/* Three Distinct Category Editorial Panels */}
        <section
          aria-labelledby="categories-heading"
          style={{ maxWidth: '1240px', margin: '0 auto', padding: '48px 16px 24px' }}
        >
          <div style={{ marginBottom: '24px' }}>
            <h2
              id="categories-heading"
              className="bk-display"
              style={{
                margin: 0,
                fontSize: 'clamp(1.625rem, 2.8vw, 2.25rem)',
                color: 'var(--bk-text)',
              }}
            >
              Three curated ways to book locally
            </h2>
            <p style={{ margin: '6px 0 0', color: 'var(--bk-text-secondary)' }}>
              Each category uses dedicated search, availability, and request-review workflows.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
              gap: '20px',
            }}
          >
            {/* Hotels Panel — Amber Gold accent */}
            <article
              className="bk-card"
              style={{
                backgroundColor: 'var(--bk-cat-hotel-tint)',
                borderColor: 'var(--bk-cat-hotel-accent)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div style={{ aspectRatio: '16 / 10', overflow: 'hidden' }}>
                <img
                  src="/images/hotel-lobby.jpg"
                  alt="Boutique hotel reception lounge"
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
              <div style={{ padding: '20px', display: 'grid', gap: '10px', flex: 1 }}>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: '#8F5B1E',
                  }}
                >
                  Hotels · Nightly Stays
                </span>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>
                  Comfortable stays with clear nightly totals
                </h3>
                <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--bk-text-secondary)' }}>
                  Compare room types, occupancy limits, and check-in/out terms before sending a stay
                  request.
                </p>
                <div style={{ marginTop: 'auto', paddingTop: '8px' }}>
                  <Link href="/hotels" className="bk-btn bk-btn--secondary">
                    Explore hotels
                  </Link>
                </div>
              </div>
            </article>

            {/* Restaurants Panel — Terracotta / Burgundy accent */}
            <article
              className="bk-card"
              style={{
                backgroundColor: 'var(--bk-cat-restaurant-tint)',
                borderColor: 'var(--bk-cat-restaurant-accent)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div style={{ aspectRatio: '16 / 10', overflow: 'hidden' }}>
                <img
                  src="/images/restaurant-lounge.jpg"
                  alt="Warm terracotta-toned restaurant interior"
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
              <div style={{ padding: '20px', display: 'grid', gap: '10px', flex: 1 }}>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: 'var(--bk-cat-restaurant-deep)',
                  }}
                >
                  Restaurants · Table Reservations
                </span>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>
                  Reserve the right table for your group
                </h3>
                <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--bk-text-secondary)' }}>
                  Choose your dining session and party size with upfront reservation vs meal cost
                  clarity.
                </p>
                <div style={{ marginTop: 'auto', paddingTop: '8px' }}>
                  <Link href="/restaurants" className="bk-btn bk-btn--secondary">
                    Browse restaurants
                  </Link>
                </div>
              </div>
            </article>

            {/* Salon & Spa Panel — Soft Sage + Forest Green */}
            <article
              className="bk-card"
              style={{
                backgroundColor: 'var(--bk-cat-salon-tint)',
                borderColor: 'var(--bk-cat-salon-accent)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div style={{ aspectRatio: '16 / 10', overflow: 'hidden' }}>
                <img
                  src="/images/salon-haircut.jpg"
                  alt="Clean modern hair salon and grooming studio"
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
              <div style={{ padding: '20px', display: 'grid', gap: '10px', flex: 1 }}>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: 'var(--bk-primary)',
                  }}
                >
                  Salon &amp; Spa · Appointments
                </span>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>
                  Timed grooming and wellness sessions
                </h3>
                <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--bk-text-secondary)' }}>
                  Pick services with exact durations, buffer protection, and optional staff
                  preferences.
                </p>
                <div style={{ marginTop: 'auto', paddingTop: '8px' }}>
                  <Link href="/salon-spa" className="bk-btn bk-btn--secondary">
                    Explore salon &amp; spa
                  </Link>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* Featured Discovery */}
        {demoEnabled && (
          <section
            aria-labelledby="featured-heading"
            style={{ maxWidth: '1240px', margin: '0 auto', padding: '32px 16px' }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '20px',
              }}
            >
              <div>
                <h2
                  id="featured-heading"
                  className="bk-display"
                  style={{ margin: 0, fontSize: 'clamp(1.5rem, 2.5vw, 2rem)' }}
                >
                  Featured listings in {destination || defaultCity}
                </h2>
                <p style={{ margin: '4px 0 0', color: 'var(--bk-text-secondary)' }}>
                  {demoEnabled
                    ? 'Development demo fixtures shown below — never presented as live verified providers.'
                    : 'Verified, published providers in your selected city.'}
                </p>
              </div>
            </div>

            {featuredBusinesses.length === 0 ? (
              <EmptyState
                title="No published listings yet"
                description="Verified providers in your selected city will appear here once published."
                actionLabel="Explore hotels"
                onAction={() => router.push('/hotels')}
              />
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
                  gap: '20px',
                }}
              >
                {featuredBusinesses.map((biz) => (
                  <BusinessCard key={biz.slug} business={biz} href={`/business/${biz.slug}`} />
                ))}
              </div>
            )}
          </section>
        )}

        {/* How BOOKKARO Works */}
        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          style={{
            backgroundColor: 'var(--bk-surface)',
            borderTop: '1px solid var(--bk-divider)',
            borderBottom: '1px solid var(--bk-divider)',
            padding: '48px 16px',
            marginTop: '16px',
          }}
        >
          <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
            <h2
              id="how-heading"
              className="bk-display"
              style={{ margin: '0 0 8px', fontSize: 'clamp(1.5rem, 2.5vw, 2rem)' }}
            >
              How BOOKKARO confirmation works
            </h2>
            <p style={{ margin: '0 0 24px', color: 'var(--bk-text-secondary)', maxWidth: '64ch' }}>
              A submitted request is tentative until the provider accepts and commits availability.
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                gap: '20px',
              }}
            >
              <div
                style={{
                  padding: '20px',
                  border: '1px solid var(--bk-divider)',
                  borderRadius: 'var(--bk-radius-md)',
                  backgroundColor: 'var(--bk-canvas)',
                }}
              >
                <div style={{ fontWeight: 800, color: 'var(--bk-primary)', marginBottom: '6px' }}>
                  01 · Discover
                </div>
                <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--bk-text-secondary)' }}>
                  Compare rooms, tables, or salon services with transparent prices and cancellation
                  terms.
                </p>
              </div>

              <div
                style={{
                  padding: '20px',
                  border: '1px solid var(--bk-divider)',
                  borderRadius: 'var(--bk-radius-md)',
                  backgroundColor: 'var(--bk-canvas)',
                }}
              >
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}
                >
                  <strong style={{ color: 'var(--bk-primary)' }}>02 · Send a request</strong>
                  <StatusBadge tone="requested" label="Requested" />
                </div>
                <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--bk-text-secondary)' }}>
                  Submitting a request holds zero capacity. The provider reviews your selection
                  within their staffed response window.
                </p>
              </div>

              <div
                style={{
                  padding: '20px',
                  border: '1px solid var(--bk-divider)',
                  borderRadius: 'var(--bk-radius-md)',
                  backgroundColor: 'var(--bk-canvas)',
                }}
              >
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}
                >
                  <strong style={{ color: 'var(--bk-primary)' }}>03 · Provider confirmation</strong>
                  <StatusBadge tone="confirmed" label="Confirmed" />
                </div>
                <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--bk-text-secondary)' }}>
                  Once accepted, your room nights, table, or staff slot is locked atomically. Pay
                  directly at the venue.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Provider Partner Invitation */}
        <section
          aria-labelledby="provider-cta-heading"
          style={{ maxWidth: '1240px', margin: '48px auto 0', padding: '0 16px' }}
        >
          <div
            style={{
              backgroundColor: 'var(--bk-primary)',
              color: 'var(--bk-primary-contrast)',
              borderRadius: 'var(--bk-radius-lg)',
              overflow: 'hidden',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
              alignItems: 'center',
            }}
          >
            <div style={{ padding: '32px', display: 'grid', gap: '14px' }}>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: '#F3D299',
                }}
              >
                For Patna Hospitality &amp; Wellness Businesses
              </span>
              <h2
                id="provider-cta-heading"
                className="bk-display"
                style={{ margin: 0, fontSize: 'clamp(1.625rem, 2.8vw, 2.25rem)', color: '#FFFFFF' }}
              >
                Manage requests, inventory, and billing in one workspace.
              </h2>
              <p style={{ margin: 0, fontSize: '0.9375rem', color: '#E4E8DE', lineHeight: 1.6 }}>
                Accept or decline requests on your schedule, protect manual walk-in blocks, and
                collect payments directly from customers.
              </p>
              <div style={{ paddingTop: '6px' }}>
                <Link
                  href="/provider"
                  className="bk-btn"
                  style={{
                    backgroundColor: '#FFFFFF',
                    color: 'var(--bk-primary)',
                    borderColor: '#FFFFFF',
                  }}
                >
                  Open provider workspace
                </Link>
              </div>
            </div>

            <div style={{ height: '100%', minHeight: '240px', overflow: 'hidden' }}>
              <img
                src="/images/hero-patna-craft.jpg"
                alt="Local hospitality and grooming craft in Patna"
                loading="lazy"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
