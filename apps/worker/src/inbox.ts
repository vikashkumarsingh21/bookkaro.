import type { PoolClient } from 'pg';
import {
  renderNotificationTemplate,
  type TemplateEventType,
} from '@bookkaro/api/notification-templates';
import type { OutboxRow } from './outbox-processor.js';

export async function deliverBookingInbox(event: OutboxRow, client: PoolClient) {
  if (event.aggregate_type !== 'BOOKING' && event.aggregate_type !== 'AMENDMENT') return;
  const bookingId =
    event.aggregate_type === 'BOOKING' ? event.aggregate_id : event.payload.bookingId;
  if (!bookingId) return;
  const result = await client.query(
    `SELECT b.booking_ref,b.category_code,b.starts_at,b.timezone_snapshot,b.response_deadline,
      p.display_name,recipient.id,recipient.locale
     FROM bookkaro.bookings b JOIN bookkaro.providers p ON p.id=b.provider_id
     JOIN bookkaro.profiles recipient ON recipient.id=b.customer_id OR EXISTS (
       SELECT 1 FROM bookkaro.provider_memberships m WHERE m.user_id=recipient.id AND m.provider_id=b.provider_id
       AND m.status='ACTIVE' AND (m.role='PROVIDER_OWNER' OR (m.role='BRANCH_MANAGER' AND m.branch_id=b.branch_id)))
     WHERE b.id=$1 AND recipient.status='ACTIVE'`,
    [bookingId],
  );
  for (const r of result.rows) {
    const f = new Intl.DateTimeFormat(r.locale, {
      timeZone: r.timezone_snapshot,
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const msg = renderNotificationTemplate({
      eventType: event.event_type as TemplateEventType,
      locale: r.locale,
      bookingRef: r.booking_ref,
      businessName: r.display_name,
      scheduleSummary: f.format(r.starts_at),
      deadlineLabel: f.format(r.response_deadline),
    });
    await client.query(
      `INSERT INTO bookkaro.in_app_notifications
      (source_event_id,recipient_id,aggregate_type,aggregate_id,category_code,title,safe_preview,locale)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (source_event_id,recipient_id) DO NOTHING`,
      [
        event.id,
        r.id,
        event.aggregate_type,
        event.aggregate_id,
        r.category_code,
        msg.title,
        msg.body,
        msg.locale,
      ],
    );
  }
}
