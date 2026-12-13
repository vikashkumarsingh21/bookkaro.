-- 0014_milestone4_rls.sql
-- Milestone 4: Row-Level Security on booking, allocation, block, and outbox tables.

ALTER TABLE bookkaro.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.booking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.outbox_consumer_dedup ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.manual_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.hotel_nightly_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.resource_reservations ENABLE ROW LEVEL SECURITY;

CREATE POLICY bookings_select_scoped ON bookkaro.bookings
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['SUPPORT_AGENT', 'VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );

CREATE POLICY booking_events_select_scoped ON bookkaro.booking_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bookkaro.bookings b
      WHERE b.id = booking_events.booking_id AND b.customer_id = auth.uid()
    )
    OR bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['SUPPORT_AGENT', 'SUPER_ADMIN'])
  );

CREATE POLICY manual_blocks_select_scoped ON bookkaro.manual_blocks
  FOR SELECT TO authenticated
  USING (bookkaro.is_active_provider_member(provider_id, branch_id));

CREATE POLICY hna_select_scoped ON bookkaro.hotel_nightly_allocations
  FOR SELECT TO authenticated
  USING (bookkaro.is_active_provider_member(provider_id, branch_id));

CREATE POLICY rr_select_scoped ON bookkaro.resource_reservations
  FOR SELECT TO authenticated
  USING (bookkaro.is_active_provider_member(provider_id, branch_id));
