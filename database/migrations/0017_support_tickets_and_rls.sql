-- 0017_support_tickets_and_rls.sql
-- Milestone 5: Booking-linked challenge/exception tickets, append-only ticket history, and RLS.

CREATE TABLE IF NOT EXISTS bookkaro.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_ref text NOT NULL UNIQUE,
  booking_id uuid NOT NULL,
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  requester_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  issue_type text NOT NULL CHECK (
    issue_type IN (
      'COMPLETION_DISPUTED',
      'NO_SHOW_CHALLENGED',
      'FINAL_BILL_DISPUTED',
      'MISSING_EVIDENCE',
      'POLICY_BLOCKED_ACTION',
      'EARLY_FULFILMENT_REVIEW'
    )
  ),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'REOPENED')),
  assigned_to uuid NULL REFERENCES bookkaro.profiles(id),
  resolution_code text NULL,
  resolution_notes text NULL,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_ticket_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_booking
  ON bookkaro.support_tickets (booking_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bookkaro.support_ticket_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES bookkaro.support_tickets(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  actor_role text NOT NULL,
  previous_status text NULL,
  new_status text NOT NULL,
  notes text NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE bookkaro.booking_amendments ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.booking_fulfilment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.booking_final_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.support_ticket_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY amendments_select_scoped ON bookkaro.booking_amendments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bookkaro.bookings b
      WHERE b.id = booking_amendments.booking_id AND b.customer_id = auth.uid()
    )
    OR bookkaro.is_active_provider_member(provider_id, branch_id)
  );

CREATE POLICY fulfilment_select_scoped ON bookkaro.booking_fulfilment_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bookkaro.bookings b
      WHERE b.id = booking_fulfilment_events.booking_id AND b.customer_id = auth.uid()
    )
    OR bookkaro.is_active_provider_member(provider_id, branch_id)
  );

CREATE POLICY final_bills_select_scoped ON bookkaro.booking_final_bills
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bookkaro.bookings b
      WHERE b.id = booking_final_bills.booking_id AND b.customer_id = auth.uid()
    )
    OR bookkaro.is_active_provider_member(provider_id, branch_id)
  );

CREATE POLICY tickets_select_scoped ON bookkaro.support_tickets
  FOR SELECT TO authenticated
  USING (
    requester_id = auth.uid()
    OR bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['SUPPORT_AGENT', 'VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );
