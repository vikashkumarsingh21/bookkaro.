# BOOKKARO Test Evidence (Milestones 1–6)

## Executed & Passing
- `npm run build`, `npm run typecheck`, `npm run lint`
- `tests/smoke.test.ts`, `tests/milestone2-security.test.ts`, `tests/milestone3-catalogue.test.ts`, `tests/milestone4-booking.test.ts`, `tests/milestone5-lifecycle.test.ts`
- `tests/milestone6-comm-trust.test.ts`:
  - Migrations `0018`–`0020` (`in_app_notifications`, `notification_deliveries`, `provider_request_reminders`, `reviews`, `published_reviews`, `support_ticket_messages`, `ticket_messages_audience_rls`, `provider_trust_actions`).
  - `renderNotificationTemplate` & `escapeTemplateText` (truthful `BookingRequested`, `BookingCancelled`, `hi-IN` fallback, `<script>` escaping).
  - `UnconfiguredChannelAdapter` (`BLOCKED_BY_CONFIG`) & `LocalSandboxTransport`.
  - `isReminderEligible` (suppresses terminal and overdue requests).
  - RBAC (`REVIEW_MODERATE`, `TRUST_SUSPEND_REINSTATE`, `NOTIFICATIONS_OPS`, `SUPPORT_INTERNAL_NOTE` with `aal2` MFA).

## NOT RUN (Blocked Locally)
- Live PostgreSQL multi-worker outbox/reminder/review uniqueness & suspension race tests and 30-minute `NFR-008` recovery drill (`psql`, `docker`, `supabase` CLI, and `.env` `DATABASE_URL` are not present on this machine).
