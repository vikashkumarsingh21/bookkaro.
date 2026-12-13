-- 0007_rls_and_storage_policies.sql
-- Milestone 2: Row-Level Security, safe search-path helpers, public catalogue projection, and Storage buckets.

-- Safe helper functions
CREATE OR REPLACE FUNCTION bookkaro.is_active_provider_member(p_provider_id uuid, p_branch_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = bookkaro, pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM bookkaro.provider_memberships m
    JOIN bookkaro.profiles p ON p.id = m.user_id
    WHERE m.user_id = auth.uid()
      AND p.status = 'ACTIVE'
      AND m.provider_id = p_provider_id
      AND m.status = 'ACTIVE'
      AND (
        m.role = 'PROVIDER_OWNER'
        OR (p_branch_id IS NOT NULL AND m.branch_id = p_branch_id)
      )
  );
$$;

CREATE OR REPLACE FUNCTION bookkaro.has_active_platform_role(p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = bookkaro, pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM bookkaro.platform_roles pr
    JOIN bookkaro.profiles p ON p.id = pr.user_id
    WHERE pr.user_id = auth.uid()
      AND p.status = 'ACTIVE'
      AND pr.status = 'ACTIVE'
      AND pr.role = ANY (p_roles)
  );
$$;

REVOKE ALL ON FUNCTION bookkaro.is_active_provider_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bookkaro.is_active_provider_member(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION bookkaro.has_active_platform_role(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bookkaro.has_active_platform_role(text[]) TO authenticated, service_role;

-- Enable RLS on all private domain tables
ALTER TABLE bookkaro.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.platform_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.provider_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.staff_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.provider_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.provider_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.public_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.idempotency_records ENABLE ROW LEVEL SECURITY;

-- Profiles: users can read their own profile only; mutations go through NestJS /v1 API.
CREATE POLICY profiles_select_own ON bookkaro.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid());

-- Providers & branches: only active members or authorized platform roles can read directly.
CREATE POLICY providers_select_member ON bookkaro.providers
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(id, NULL)
    OR bookkaro.has_active_platform_role(ARRAY['SALES_ONBOARDING', 'VERIFICATION_ADMIN', 'SUPPORT_AGENT', 'FINANCE_ADMIN', 'SUPER_ADMIN'])
  );

CREATE POLICY branches_select_member ON bookkaro.branches
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, id)
    OR bookkaro.has_active_platform_role(ARRAY['SALES_ONBOARDING', 'VERIFICATION_ADMIN', 'SUPPORT_AGENT', 'FINANCE_ADMIN', 'SUPER_ADMIN'])
  );

-- Memberships: users see their own memberships; owners see their provider memberships.
CREATE POLICY memberships_select_scoped ON bookkaro.provider_memberships
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR bookkaro.is_active_provider_member(provider_id, branch_id)
  );

-- Private documents: never readable anonymously; only provider owner or verification/super admin.
CREATE POLICY documents_select_scoped ON bookkaro.provider_documents
  FOR SELECT TO authenticated
  USING (
    bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );

-- Public catalogue projection: exposes ONLY approved public fields of PUBLISHED providers.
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

-- Supabase Storage buckets (idempotent creation when storage schema exists)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES
      ('public-media', 'public-media', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
      ('private-evidence', 'private-evidence', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END
$$;
