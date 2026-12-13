import type { DemoBusiness } from '@bookkaro/contracts';
import { formatInrFromPaise } from '@bookkaro/contracts';
import { StatusBadge } from './StatusBadge.js';

export interface BusinessCardProps {
  business: DemoBusiness;
  href: string;
}

export function BusinessCard({ business, href }: BusinessCardProps) {
  const leadPhoto = business.photos[0];
  const categoryAccent =
    business.category === 'HOTEL_STAY'
      ? 'var(--bk-cat-hotel-accent)'
      : business.category === 'RESTAURANT_TABLE'
        ? 'var(--bk-cat-restaurant-accent)'
        : 'var(--bk-cat-salon-accent)';

  return (
    <article
      className="bk-card"
      style={{
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        borderTop: `3px solid ${categoryAccent}`,
      }}
    >
      <div
        style={{
          position: 'relative',
          aspectRatio: '16 / 10',
          backgroundColor: 'var(--bk-surface-muted)',
          overflow: 'hidden',
          borderBottom: '1px solid var(--bk-divider)',
        }}
      >
        {leadPhoto ? (
          <img
            src={leadPhoto.src}
            alt={leadPhoto.alt}
            loading="lazy"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        ) : null}
        <div style={{ position: 'absolute', top: '12px', left: '12px' }}>
          <StatusBadge tone="demo" label="Demo sample" />
        </div>
      </div>

      <div
        style={{
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          flex: 1,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: categoryAccent,
            }}
          >
            {business.categoryLabel}
          </span>
          <span style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
            {business.locality} · {business.distanceFromOriginKm.toFixed(1)} km from {business.originCity}
          </span>
        </div>

        <div>
          <h3
            style={{
              margin: 0,
              fontSize: '1.125rem',
              fontWeight: 700,
              color: 'var(--bk-text)',
              lineHeight: 1.3,
            }}
          >
            {business.name}
          </h3>
          <p
            style={{
              margin: '4px 0 0',
              fontSize: '0.9375rem',
              color: 'var(--bk-text-secondary)',
            }}
          >
            {business.shortDescription}
          </p>
        </div>

        <div
          style={{
            marginTop: 'auto',
            paddingTop: '12px',
            borderTop: '1px solid var(--bk-divider)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontSize: '1.0625rem', fontWeight: 700, color: 'var(--bk-text)' }}>
              {formatInrFromPaise(business.priceSummary.amountMinor)}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--bk-text-secondary)' }}>
              {business.priceBasisLabel}
            </div>
          </div>

          <a
            href={href}
            className="bk-btn bk-btn--primary"
            aria-label={`View ${business.name} details and request booking`}
          >
            View details
          </a>
        </div>
      </div>
    </article>
  );
}
