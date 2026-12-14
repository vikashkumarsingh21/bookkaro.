import { formatInrFromPaise } from '@bookkaro/contracts';

export interface BookingRow {
  id: string;
  booking_ref: string;
  state: string;
  category_code: string;
  starts_at: string;
  ends_at: string;
  timezone_snapshot: string;
  response_deadline: string;
  version: number;
  price_snapshot: { amountMinor?: number };
}
export function BookingList({
  rows,
  actions,
}: {
  rows: BookingRow[];
  actions?: (row: BookingRow) => React.ReactNode;
}) {
  if (!rows.length) return <p>No bookings yet.</p>;
  return rows.map((row) => {
    const format = new Intl.DateTimeFormat('en-IN', {
      timeZone: row.timezone_snapshot,
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return (
      <article key={row.id}>
        <h2>{row.booking_ref}</h2>
        <p>
          {row.state} · {row.category_code.replaceAll('_', ' ').toLowerCase()}
        </p>
        <p>
          {format.format(new Date(row.starts_at))} to {format.format(new Date(row.ends_at))} (
          {row.timezone_snapshot})
        </p>
        {row.state === 'REQUESTED' && (
          <p>Awaiting provider response by {format.format(new Date(row.response_deadline))}.</p>
        )}
        {typeof row.price_snapshot?.amountMinor === 'number' && (
          <p>{formatInrFromPaise(row.price_snapshot.amountMinor)} · Pay at provider</p>
        )}
        {actions?.(row)}
      </article>
    );
  });
}
