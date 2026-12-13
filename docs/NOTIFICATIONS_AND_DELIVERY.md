# BOOKKARO Notifications, Templates & Delivery (Milestone 6)

- **Separation of Concerns**:
  - `bookkaro.outbox_events`: Committed domain facts; retained for independent consumers (notification vs future billing).
  - `bookkaro.notification_deliveries`: Unique `(outbox_event_id, recipient_id, channel)` with pinned `template_version` and `locale`, explicit `delivery_state` (`QUEUED`, `PROCESSING`, `ACCEPTED_BY_VENDOR`, `CONFIRMED_DELIVERED`, `RETRYING`, `PERMANENTLY_FAILED`, `SUPPRESSED`, `BLOCKED_BY_CONFIG`, `AMBIGUOUS_RESULT`).
  - `bookkaro.notification_delivery_attempts`: Append-only attempt history.
  - `bookkaro.in_app_notifications`: Recipient inbox with independent `read_at`. Marking read never alters booking state or bill approval.
- **Templates (`apps/api/src/notifications/templates.ts`)**: Versioned, HTML-escaped, `en-IN` + `hi-IN` fallback (`FR-045` `Should`). `BookingRequested` states "awaiting provider confirmation" and "No room, table, or staff slot is reserved yet."
- **Channel Readiness**: `UnconfiguredChannelAdapter` returns `BLOCKED_BY_CONFIG` (unconfigured channels never appear delivered). `LocalSandboxTransport` provides isolated dev/test delivery.
- **Reminders (`apps/worker/src/reminder-job.ts`)**: Unique `(booking_id, deadline_snapshot, reminder_stage)`, rechecks `REQUESTED` + future `response_deadline`, suppresses stale reminders after outage/terminal transitions.
