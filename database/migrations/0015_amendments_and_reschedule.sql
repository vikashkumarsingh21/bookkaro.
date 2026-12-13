-- 0015_amendments_and_reschedule.sql
-- Milestone 5: Booking amendment proposals, approvals, and reschedule tracking.

CREATE TABLE IF NOT EXISTS bookkaro.booking_amendments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL,
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  category_code text NOT NULL REFERENCES bookkaro.categories(code),
  amendment_version integer NOT NULL DEFAULT 1 CHECK (amendment_version >= 1),
  base_booking_version integer NOT NULL CHECK (base_booking_version >= 1),
  current_selection_json jsonb NOT NULL,
  proposed_selection_json jsonb NOT NULL,
  revised_price_snapshot jsonb NOT NULL,
  revised_policy_snapshot jsonb NOT NULL,
  quote_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  proposed_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  customer_approved_by uuid NULL REFERENCES bookkaro.profiles(id),
  customer_approved_at timestamptz NULL,
  provider_approved_by uuid NULL REFERENCES bookkaro.profiles(id),
  provider_approved_at timestamptz NULL,
  status text NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (
    status IN (
      'PENDING_APPROVAL',
      'READY_TO_APPLY',
      'APPLIED',
      'REJECTED',
      'WITHDRAWN',
      'EXPIRED',
      'STALE'
    )
  ),
  applied_booking_version integer NULL,
  reason text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_amend_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_amendments_booking_status
  ON bookkaro.booking_amendments (booking_id, status, expires_at);

ALTER TABLE bookkaro.bookings
  ADD COLUMN IF NOT EXISTS current_amendment_id uuid NULL REFERENCES bookkaro.booking_amendments(id),
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid NULL REFERENCES bookkaro.profiles(id),
  ADD COLUMN IF NOT EXISTS cancellation_reason text NULL;
