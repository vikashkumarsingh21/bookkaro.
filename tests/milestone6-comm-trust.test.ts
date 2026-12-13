import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AuthenticatedPrincipal } from '../packages/contracts/dist/index.js';
import { evaluateAuthorization } from '../apps/api/dist/auth/permissions.js';
import {
  LocalSandboxTransport,
  UnconfiguredChannelAdapter,
} from '../apps/api/dist/notifications/channel-adapter.js';
import {
  escapeTemplateText,
  renderNotificationTemplate,
} from '../apps/api/dist/notifications/templates.js';
import { isReminderEligible } from '../apps/worker/dist/reminder-job.js';

// 1. Verify Milestone 6 SQL migrations (0018-0020)
const m6Files = [
  'database/migrations/0018_notifications_and_reminders.sql',
  'database/migrations/0019_reviews_and_moderation.sql',
  'database/migrations/0020_support_messages_and_trust_rls.sql',
];
const m6Sql = m6Files.map((f) => readFileSync(resolve(process.cwd(), f), 'utf8')).join('\n');

assert.match(m6Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.in_app_notifications/);
assert.match(m6Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.notification_deliveries/);
assert.match(m6Sql, /UNIQUE \(outbox_event_id, recipient_id, channel\)/);
assert.match(m6Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.provider_request_reminders/);
assert.match(m6Sql, /UNIQUE \(booking_id, deadline_snapshot, reminder_stage\)/);
assert.match(m6Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.reviews/);
assert.match(m6Sql, /bookkaro_public\.published_reviews/);
assert.match(m6Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.support_ticket_messages/);
assert.match(m6Sql, /ticket_messages_audience_rls/);
assert.match(m6Sql, /CREATE TABLE IF NOT EXISTS bookkaro\.provider_trust_actions/);

// 2. Truthful templates, Hindi fallback, and XSS escaping
const reqTpl = renderNotificationTemplate({
  eventType: 'BookingRequested',
  locale: 'en-IN',
  bookingRef: 'BK-1001',
  businessName: 'Demo <script>alert(1)</script> Inn',
  scheduleSummary: '18-20 Dec 2026',
  deadlineLabel: '18 Dec 10:30 IST',
});
assert.match(reqTpl.title, /awaiting provider confirmation/i);
assert.match(reqTpl.body, /No room, table, or staff slot is reserved yet/i);
assert.ok(!reqTpl.body.includes('<script>'));
assert.ok(reqTpl.body.includes('&lt;script&gt;'));

const cancelTpl = renderNotificationTemplate({
  eventType: 'BookingCancelled',
  locale: 'en-IN',
  bookingRef: 'BK-1002',
  businessName: 'Demo Salon',
  scheduleSummary: '18 Dec 11:00 IST',
});
assert.match(cancelTpl.body, /no platform refund/i);

const hiTpl = renderNotificationTemplate({
  eventType: 'BookingConfirmed',
  locale: 'hi-IN',
  bookingRef: 'BK-1003',
  businessName: 'Demo Rasoi',
  scheduleSummary: '18 Dec Dinner',
});
assert.equal(hiTpl.locale, 'hi-IN');
assert.equal(hiTpl.templateVersion, 'v1-hi');

assert.equal(escapeTemplateText('<b>test</b>'), '&lt;b&gt;test&lt;/b&gt;');

// 3. Channel adapters: unconfigured channel blocks cleanly; sandbox isolates test sends
const unconfiguredSms = new UnconfiguredChannelAdapter('SMS');
assert.equal(unconfiguredSms.configured, false);
const blockedRes = await unconfiguredSms.send({
  logicalDeliveryKey: 'k1',
  channel: 'SMS',
  recipientContact: '+919800000001',
  title: 't',
  body: 'b',
  correlationId: 'c1',
});
assert.equal(blockedRes.state, 'BLOCKED_BY_CONFIG');

const sandboxEmail = new LocalSandboxTransport('EMAIL');
const okRes = await sandboxEmail.send({
  logicalDeliveryKey: 'k2',
  channel: 'EMAIL',
  recipientContact: 'test@example.local',
  title: 't',
  body: 'b',
  correlationId: 'c2',
});
assert.equal(okRes.state, 'ACCEPTED_BY_VENDOR');
assert.equal(sandboxEmail.sentMessages.length, 1);

// 4. Reminder eligibility suppresses terminal and overdue requests
const nowMs = Date.UTC(2026, 11, 18, 10, 0, 0);
assert.equal(
  isReminderEligible({
    bookingState: 'REQUESTED',
    responseDeadlineMs: nowMs + 60_000,
    dbNowMs: nowMs,
  }),
  true,
);
assert.equal(
  isReminderEligible({
    bookingState: 'CONFIRMED',
    responseDeadlineMs: nowMs + 60_000,
    dbNowMs: nowMs,
  }),
  false,
);
assert.equal(
  isReminderEligible({
    bookingState: 'REQUESTED',
    responseDeadlineMs: nowMs - 1000,
    dbNowMs: nowMs,
  }),
  false,
);

// 5. RBAC: MFA aal2 enforcement for moderation, trust suspension, and ops notifications
const verAdminNoMfa: AuthenticatedPrincipal = {
  userId: 'ver-1',
  phoneE164: null,
  email: 'ver@bookkaro.local',
  phoneVerified: false,
  aal: 'aal1',
  tokenIssuedAtSec: 1000,
  accountStatus: 'ACTIVE',
  platformRoles: ['VERIFICATION_ADMIN'],
  memberships: [],
};
assert.equal(evaluateAuthorization(verAdminNoMfa, 'REVIEW_MODERATE').allowed, false);
assert.equal(
  evaluateAuthorization({ ...verAdminNoMfa, aal: 'aal2' }, 'REVIEW_MODERATE').allowed,
  true,
);
assert.equal(
  evaluateAuthorization({ ...verAdminNoMfa, aal: 'aal2' }, 'TRUST_SUSPEND_REINSTATE', {
    providerId: 'p1',
  }).allowed,
  true,
);

const supportWithMfa: AuthenticatedPrincipal = {
  ...verAdminNoMfa,
  aal: 'aal2',
  platformRoles: ['SUPPORT_AGENT'],
};
assert.equal(evaluateAuthorization(supportWithMfa, 'NOTIFICATIONS_OPS').allowed, true);
assert.equal(evaluateAuthorization(supportWithMfa, 'SUPPORT_INTERNAL_NOTE').allowed, true);
assert.equal(evaluateAuthorization(supportWithMfa, 'TRUST_SUSPEND_REINSTATE', { providerId: 'p1' }).allowed, false);

console.log('BOOKKARO Milestone 6 notifications, reviews, moderation, support, and trust tests passed.');
