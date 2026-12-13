-- 0012_booking_core_and_snapshots.sql
-- Milestone 4: Bookings with immutable request-time snapshots, append-only history, and durable outbox.

CREATE TABLE IF NOT EXISTS bookkaro.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_ref text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  category_code text NOT NULL REFERENCES bookkaro.categories(code),
  state text NOT NULL DEFAULT 'REQUESTED' CHECK (
    state IN ('REQUESTED', 'CONFIRMED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'COMPLETED', 'NO_SHOW')
  ),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  response_deadline timestamptz NOT NULL,
  timezone_snapshot text NOT NULL,
  price_snapshot jsonb NOT NULL,
  policy_snapshot jsonb NOT NULL,
  agreement_snapshot jsonb NOT NULL,
  category_snapshot jsonb NOT NULL,
  selection_json jsonb NOT NULL,
  decline_reason text NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_booking_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  UNIQUE (id, provider_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookkaro.bookings (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_provider_state ON bookkaro.bookings (provider_id, branch_id, state, response_deadline);
CREATE INDEX IF NOT EXISTS idx_bookings_expiry_scan ON bookkaro.bookings (state, response_deadline) WHERE state = 'REQUESTED';

CREATE TABLE IF NOT EXISTS bookkaro.booking_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL,
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  aggregate_version integer NOT NULL CHECK (aggregate_version >= 1),
  event_type text NOT NULL,
  actor_id uuid NULL REFERENCES bookkaro.profiles(id),
  actor_role text NOT NULL,
  previous_state text NULL,
  new_state text NOT NULL,
  reason text NULL,
  safe_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_be_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id),
  UNIQUE (booking_id, aggregate_version, event_type)
);

CREATE OR REPLACE FUNCTION bookkaro.prevent_booking_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = bookkaro, pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'bookkaro.booking_events is append-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_booking_events_append_only ON bookkaro.booking_events;
CREATE TRIGGER trg_booking_events_append_only
  BEFORE UPDATE OR DELETE ON bookkaro.booking_events
  FOR EACH ROW
  EXECUTE FUNCTION bookkaro.prevent_booking_event_mutation();

CREATE TABLE IF NOT EXISTS bookkaro.outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_id uuid NOT NULL,
  aggregate_type text NOT NULL,
  aggregate_version integer NOT NULL CHECK (aggregate_version >= 1),
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  locked_by text NULL,
  lease_until timestamptz NULL,
  last_error text NULL,
  delivered_at timestamptz NULL,
  dead_lettered_at timestamptz NULL,
  UNIQUE (aggregate_id, aggregate_version, event_type)
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending
  ON bookkaro.outbox_events (available_at ASC)
  WHERE delivered_at IS NULL AND dead_lettered_at IS NULL;

CREATE TABLE IF NOT EXISTS bookkaro.outbox_consumer_dedup (
  consumer_name text NOT NULL,
  outbox_event_id uuid NOT NULL REFERENCES bookkaro.outbox_events(id),
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer_name, outbox_event_id)
);
