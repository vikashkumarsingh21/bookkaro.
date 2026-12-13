-- 0011_milestone3_rls_and_projections.sql
-- Milestone 3: RLS on all catalogue tables and approved public search/detail projections.

ALTER TABLE bookkaro.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.capacity_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.service_unit_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.calendar_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.verification_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.hotel_room_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.hotel_rate_plan_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.hotel_nightly_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.restaurant_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.restaurant_session_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.restaurant_session_table_eligibility ENABLE ROW LEVEL SECURITY;

-- Scoped read policies for active provider/branch members and platform admins
CREATE POLICY services_select_scoped ON bookkaro.services
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPPORT_AGENT', 'SUPER_ADMIN'])
  );

CREATE POLICY capacity_units_select_scoped ON bookkaro.capacity_units
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPPORT_AGENT', 'SUPER_ADMIN'])
  );

CREATE POLICY calendar_rules_select_scoped ON bookkaro.calendar_rules
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPPORT_AGENT', 'SUPER_ADMIN'])
  );

CREATE POLICY verification_cases_select_scoped ON bookkaro.verification_cases
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, NULL)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );

CREATE POLICY hotel_rooms_select_scoped ON bookkaro.hotel_room_types
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );

CREATE POLICY hotel_rates_select_scoped ON bookkaro.hotel_rate_plan_versions
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );

CREATE POLICY hotel_inv_select_scoped ON bookkaro.hotel_nightly_inventory
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );

CREATE POLICY rest_tables_select_scoped ON bookkaro.restaurant_tables
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );

CREATE POLICY rest_sessions_select_scoped ON bookkaro.restaurant_session_rules
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );

-- Refresh public projection to include slug-friendly provider_ref & category_code
CREATE OR REPLACE VIEW bookkaro_public.published_branches AS
SELECT
  b.id AS branch_id,
  b.provider_id,
  p.provider_ref,
  p.display_name AS business_name,
  p.primary_category,
  p.verification_scope,
  b.branch_name,
  b.city,
  b.locality,
  b.address,
  b.location,
  b.timezone,
  b.public_contact_phone
FROM bookkaro.branches b
JOIN bookkaro.providers p ON p.id = b.provider_id
WHERE p.status = 'PUBLISHED'
  AND b.status = 'ACTIVE';

GRANT SELECT ON bookkaro_public.published_branches TO anon, authenticated;
