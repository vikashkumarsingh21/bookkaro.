'use client';

import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import type { DemoBusiness } from '@bookkaro/contracts';
import { formatInrFromPaise } from '@bookkaro/contracts';
import { StatusBadge } from '@bookkaro/ui';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

export interface BusinessDetailViewProps {
  business: DemoBusiness;
}

export function BusinessDetailView({ business }: BusinessDetailViewProps) {
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const selectedCity = searchParams.get('city') ?? business.city;

  const backHref =
    business.category === 'HOTEL_STAY'
      ? `/hotels${qs ? `?${qs}` : ''}`
      : business.category === 'RESTAURANT_TABLE'
        ? `/restaurants${qs ? `?${qs}` : ''}`
        : `/salon-spa${qs ? `?${qs}` : ''}`;

  const requestHref = `/business/${business.slug}/request${qs ? `?${qs}` : ''}`;

  return (
    <div>
      <SiteHeader selectedCity={selectedCity} />

      <main id="main-content" style={{ maxWidth: '1120px', margin: '0 auto', padding: '28px 16px' }}>
        <div style={{ marginBottom: '16px' }}>
          <Link href={backHref} style={{ color: 'var(--bk-primary)', fontWeight: 600 }}>
            ← Back to {business.categoryLabel.toLowerCase()} results
          </Link>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '16px',
            flexWrap: 'wrap',
            marginBottom: '20px',
          }}
        >
          <div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
              <StatusBadge tone="demo" label="Demo sample business" />
              <span
                style={{
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                  color: 'var(--bk-accent)',
                  alignSelf: 'center',
                }}
              >
                {business.category}
              </span>
            </div>
            <h1
              className="bk-display"
              style={{ margin: '0 0 6px', fontSize: 'clamp(1.75rem, 3vw, 2.375rem)' }}
            >
              {business.name}
            </h1>
            <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
              {business.branchName} · {business.locality}, {business.city} ·{' '}
              {business.distanceFromOriginKm.toFixed(1)} km from {selectedCity}
            </p>
          </div>

          <Link href={requestHref} className="bk-btn bk-btn--primary">
            Continue to booking request
          </Link>
        </div>

        {/* Photo Gallery */}
        <section
          aria-label="Illustrative photo gallery"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
            gap: '16px',
            marginBottom: '28px',
          }}
        >
          {business.photos.map((photo, index) => (
            <figure
              key={`${photo.src}-${index}`}
              style={{
                margin: 0,
                backgroundColor: 'var(--bk-surface)',
                border: '1px solid var(--bk-divider)',
                borderRadius: 'var(--bk-radius-md)',
                overflow: 'hidden',
              }}
            >
              <div style={{ aspectRatio: '16 / 10', backgroundColor: 'var(--bk-surface-muted)' }}>
                <img
                  src={photo.src}
                  alt={photo.alt}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
              <figcaption
                style={{
                  padding: '8px 12px',
                  fontSize: '0.75rem',
                  color: 'var(--bk-text-secondary)',
                }}
              >
                Illustrative category photograph (not verified premises).
              </figcaption>
            </figure>
          ))}
        </section>

        {/* Details Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
            gap: '24px',
            alignItems: 'start',
          }}
        >
          {/* Left: Offerings & Facilities */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <section
              style={{
                backgroundColor: 'var(--bk-surface)',
                border: '1px solid var(--bk-divider)',
                borderRadius: 'var(--bk-radius-md)',
                padding: '20px',
              }}
            >
              <h2 style={{ margin: '0 0 10px', fontSize: '1.25rem' }}>
                {business.category === 'HOTEL_STAY'
                  ? 'Room types & per-night rates (Demo)'
                  : business.category === 'RESTAURANT_TABLE'
                    ? 'Dining sessions & table terms (Demo)'
                    : 'Services & durations (Demo)'}
              </h2>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {business.category === 'HOTEL_STAY'
                  ? business.roomTypes.map((room) => (
                      <div
                        key={room.id}
                        style={{
                          padding: '12px',
                          backgroundColor: 'var(--bk-canvas)',
                          border: '1px solid var(--bk-divider)',
                          borderRadius: 'var(--bk-radius-sm)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <strong>{room.name}</strong>
                          <div style={{ fontSize: '0.875rem', color: 'var(--bk-text-secondary)' }}>
                            {room.bedConfig} · Up to {room.maxAdults} adults, {room.maxChildren}{' '}
                            children
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <strong>{formatInrFromPaise(room.nightlyRate.amountMinor)}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--bk-text-secondary)' }}>
                            per night
                          </div>
                        </div>
                      </div>
                    ))
                  : null}

                {business.category === 'RESTAURANT_TABLE'
                  ? business.sessions.map((sess) => (
                      <div
                        key={sess.id}
                        style={{
                          padding: '12px',
                          backgroundColor: 'var(--bk-canvas)',
                          border: '1px solid var(--bk-divider)',
                          borderRadius: 'var(--bk-radius-sm)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <strong>{sess.label}</strong>
                          <div style={{ fontSize: '0.875rem', color: 'var(--bk-text-secondary)' }}>
                            {sess.timeWindow} · {sess.minSpendNote}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <strong>
                            {sess.reservationCharge.amountMinor === 0
                              ? 'No booking fee'
                              : formatInrFromPaise(sess.reservationCharge.amountMinor)}
                          </strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--bk-text-secondary)' }}>
                            table reservation
                          </div>
                        </div>
                      </div>
                    ))
                  : null}

                {business.category === 'SALON_APPOINTMENT'
                  ? business.services.map((srv) => (
                      <div
                        key={srv.id}
                        style={{
                          padding: '12px',
                          backgroundColor: 'var(--bk-canvas)',
                          border: '1px solid var(--bk-divider)',
                          borderRadius: 'var(--bk-radius-sm)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <strong>{srv.name}</strong>
                          <div style={{ fontSize: '0.875rem', color: 'var(--bk-text-secondary)' }}>
                            {srv.durationMinutes} min · Staff: {srv.eligibleStaff.join(', ')}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <strong>{formatInrFromPaise(srv.price.amountMinor)}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--bk-text-secondary)' }}>
                            {srv.priceKind === 'FIXED' ? 'fixed estimate' : 'starting price'}
                          </div>
                        </div>
                      </div>
                    ))
                  : null}
              </div>
            </section>

            <section
              style={{
                backgroundColor: 'var(--bk-surface)',
                border: '1px solid var(--bk-divider)',
                borderRadius: 'var(--bk-radius-md)',
                padding: '20px',
              }}
            >
              <h2 style={{ margin: '0 0 10px', fontSize: '1.125rem' }}>Facilities</h2>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: '18px',
                  color: 'var(--bk-text-secondary)',
                  display: 'grid',
                  gap: '6px',
                }}
              >
                {business.facilities.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </section>
          </div>

          {/* Right: Branch, Terms & Action */}
          <aside
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            <div>
              <h2 style={{ margin: '0 0 8px', fontSize: '1.125rem' }}>Branch &amp; public contact</h2>
              <p style={{ margin: '0 0 4px', fontSize: '0.9375rem', color: 'var(--bk-text-secondary)' }}>
                {business.addressLine}
              </p>
              <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--bk-text-secondary)' }}>
                Phone: {business.publicContactPhone}
              </p>
              {business.category === 'HOTEL_STAY' ? (
                <p style={{ margin: '8px 0 0', fontSize: '0.875rem' }}>
                  Check-in: {business.checkInTime} · Check-out: {business.checkOutTime}
                </p>
              ) : null}
              {business.category === 'RESTAURANT_TABLE' ? (
                <p style={{ margin: '8px 0 0', fontSize: '0.875rem' }}>
                  Cuisine: {business.cuisineSummary} · Arrival grace: {business.arrivalGraceMinutes}{' '}
                  min
                </p>
              ) : null}
              {business.category === 'SALON_APPOINTMENT' ? (
                <p style={{ margin: '8px 0 0', fontSize: '0.875rem' }}>
                  Hours: {business.openingHours}
                </p>
              ) : null}
            </div>

            <div style={{ borderTop: '1px solid var(--bk-divider)', paddingTop: '14px' }}>
              <h3 style={{ margin: '0 0 6px', fontSize: '1rem' }}>Booking &amp; cancellation terms</h3>
              <p style={{ margin: '0 0 8px', fontSize: '0.875rem', color: 'var(--bk-text-secondary)' }}>
                {business.bookingTerms}
              </p>
              <p style={{ margin: '0 0 8px', fontSize: '0.875rem', color: 'var(--bk-text-secondary)' }}>
                {business.cancellationTerms}
              </p>
              <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--bk-accent)' }}>
                {business.verificationScopeNote}
              </p>
              <p style={{ margin: '8px 0 0', fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                Reviews: No reviews yet.
              </p>
            </div>

            <Link href={requestHref} className="bk-btn bk-btn--primary" style={{ width: '100%' }}>
              Continue to booking request
            </Link>
          </aside>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
