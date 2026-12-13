import type { MoneyMinor } from '@bookkaro/contracts';
import { formatInrFromPaise } from '@bookkaro/contracts';

export interface PriceLineItem {
  label: string;
  amount: MoneyMinor;
}

export interface PriceSummaryProps {
  title?: string;
  items: PriceLineItem[];
  total: MoneyMinor;
  totalLabel?: string;
  disclosure: string;
}

export function PriceSummary({
  title = 'Price summary',
  items,
  total,
  totalLabel = 'Estimated total (Pay at provider)',
  disclosure,
}: PriceSummaryProps) {
  return (
    <section
      aria-label={title}
      style={{
        backgroundColor: 'var(--bk-canvas)',
        border: '1px solid var(--bk-divider)',
        borderRadius: 'var(--bk-radius-md)',
        padding: '16px',
      }}
    >
      <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 700 }}>{title}</h3>
      <dl style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {items.map((item) => (
          <div
            key={item.label}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: '12px',
              fontSize: '0.9375rem',
            }}
          >
            <dt style={{ color: 'var(--bk-text-secondary)' }}>{item.label}</dt>
            <dd style={{ margin: 0, fontWeight: 600 }}>{formatInrFromPaise(item.amount.amountMinor)}</dd>
          </div>
        ))}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: '12px',
            paddingTop: '10px',
            borderTop: '1px solid var(--bk-divider)',
            fontSize: '1rem',
            fontWeight: 700,
          }}
        >
          <dt>{totalLabel}</dt>
          <dd style={{ margin: 0, color: 'var(--bk-primary)' }}>
            {formatInrFromPaise(total.amountMinor)}
          </dd>
        </div>
      </dl>
      <p style={{ margin: '10px 0 0', fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
        {disclosure}
      </p>
    </section>
  );
}
