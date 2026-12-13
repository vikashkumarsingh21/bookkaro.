-- 0003_providers_and_branches.sql
-- Milestone 2: Providers, branches, PostGIS coordinates, and composite ownership keys.

CREATE TABLE IF NOT EXISTS bookkaro.providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_ref text NOT NULL UNIQUE,
  legal_name text NOT NULL,
  display_name text NOT NULL,
  primary_category text NOT NULL CHECK (
    primary_category IN ('HOTEL_STAY', 'RESTAURANT_TABLE', 'SALON_APPOINTMENT')
  ),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (
    status IN ('DRAFT', 'VERIFICATION_REVIEW', 'APPROVED', 'PUBLISHED', 'SUSPENDED', 'DEACTIVATED')
  ),
  verification_scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookkaro.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_name text NOT NULL,
  city text NOT NULL DEFAULT 'Patna, Bihar',
  locality text NOT NULL,
  address jsonb NOT NULL,
  location geography(Point, 4326) NULL,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  public_contact_phone text NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'SUSPENDED')),
  schedule_version integer NOT NULL DEFAULT 1 CHECK (schedule_version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_branches_provider ON bookkaro.branches (provider_id);
CREATE INDEX IF NOT EXISTS idx_branches_location_gist ON bookkaro.branches USING GIST (location);
