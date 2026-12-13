-- 0018_notifications_and_reminders.sql
-- Milestone 6: In-app notifications, durable deliveries, attempt history, and provider reminders.

CREATE TABLE IF NOT EXISTS bookkaro.in_app_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  source_event_id uuid NOT NULL REFERENCES bookkaro.outbox_events(id),
  aggregate_type text NOT NULL,
  aggregate_id uuid NOT NULL,
  category_code text NULL,
  title text NOT NULL,
  safe_preview text NOT NULL,
  locale text NOT NULL DEFAULT 'en-IN',
  read_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_event_id, recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_in_app_notif_recipient_unread
  ON bookkaro.in_app_notifications (recipient_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS bookkaro.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outbox_event_id uuid NOT NULL REFERENCES bookkaro.outbox_events(id),
  recipient_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  channel text NOT NULL CHECK (channel IN ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP', 'PUSH')),
  template_version text NOT NULL,
  locale text NOT NULL DEFAULT 'en-IN',
  delivery_state text NOT NULL CHECK (
    delivery_state IN (
      'QUEUED',
      'PROCESSING',
      'ACCEPTED_BY_VENDOR',
      'CONFIRMED_DELIVERED',
      'RETRYING',
      'PERMANENTLY_FAILED',
      'SUPPRESSED',
      'BLOCKED_BY_CONFIG',
      'AMBIGUOUS_RESULT'
    )
  ),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NULL,
  vendor_reference text NULL,
  error_class text NULL,
  correlation_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outbox_event_id, recipient_id, channel)
);

CREATE TABLE IF NOT EXISTS bookkaro.notification_delivery_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id uuid NOT NULL REFERENCES bookkaro.notification_deliveries(id) ON DELETE RESTRICT,
  attempt_number integer NOT NULL CHECK (attempt_number >= 1),
  outcome text NOT NULL,
  vendor_reference text NULL,
  error_class text NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookkaro.provider_request_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookkaro.bookings(id) ON DELETE RESTRICT,
  deadline_snapshot timestamptz NOT NULL,
  reminder_stage text NOT NULL CHECK (reminder_stage IN ('FIRST_REMINDER', 'PRE_EXPIRY_WARNING')),
  status text NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'DISPATCHED', 'SUPPRESSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, deadline_snapshot, reminder_stage)
);
