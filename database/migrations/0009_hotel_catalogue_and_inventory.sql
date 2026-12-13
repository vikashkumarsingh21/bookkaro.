-- 0009_hotel_catalogue_and_inventory.sql
-- Milestone 3: Hotel room types, versioned rate plans, and local-DATE nightly stock configuration.

CREATE TABLE IF NOT EXISTS bookkaro.hotel_room_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  bed_config text NOT NULL DEFAULT '',
  amenities jsonb NOT NULL DEFAULT '[]'::jsonb,
  max_adults integer NOT NULL CHECK (max_adults >= 1),
  max_children integer NOT NULL DEFAULT 0 CHECK (max_children >= 0),
  policy_version_id uuid NOT NULL REFERENCES bookkaro.policy_versions(id),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_room_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  UNIQUE (id, provider_id, branch_id)
);

CREATE TABLE IF NOT EXISTS bookkaro.hotel_rate_plan_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  nightly_rate_minor bigint NOT NULL CHECK (nightly_rate_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  date_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  stay_restrictions jsonb NOT NULL DEFAULT '{"minNights": 1, "maxNights": 30}'::jsonb,
  tax_disclosure_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  check_in_time text NOT NULL DEFAULT '13:00',
  check_out_time text NOT NULL DEFAULT '11:00',
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'RETIRED')),
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_rate_room_scoped
    FOREIGN KEY (room_type_id, provider_id, branch_id)
    REFERENCES bookkaro.hotel_room_types(id, provider_id, branch_id),
  UNIQUE (room_type_id, version)
);

CREATE OR REPLACE FUNCTION bookkaro.prevent_published_rate_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = bookkaro, pg_catalog
AS $$
BEGIN
  IF OLD.status = 'PUBLISHED' AND (
    NEW.nightly_rate_minor IS DISTINCT FROM OLD.nightly_rate_minor OR
    NEW.date_overrides IS DISTINCT FROM OLD.date_overrides OR
    NEW.tax_disclosure_json IS DISTINCT FROM OLD.tax_disclosure_json OR
    NEW.version IS DISTINCT FROM OLD.version
  ) THEN
    RAISE EXCEPTION 'Published hotel_rate_plan_versions rows are immutable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_published_rate ON bookkaro.hotel_rate_plan_versions;
CREATE TRIGGER trg_immutable_published_rate
  BEFORE UPDATE ON bookkaro.hotel_rate_plan_versions
  FOR EACH ROW
  EXECUTE FUNCTION bookkaro.prevent_published_rate_mutation();

CREATE TABLE IF NOT EXISTS bookkaro.hotel_nightly_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  stay_date date NOT NULL, -- Local calendar date; never converted through UTC midnight
  total_units integer NOT NULL CHECK (total_units >= 0),
  allocated_units integer NOT NULL DEFAULT 0 CHECK (allocated_units >= 0 AND allocated_units <= total_units),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_inv_room_scoped
    FOREIGN KEY (room_type_id, provider_id, branch_id)
    REFERENCES bookkaro.hotel_room_types(id, provider_id, branch_id),
  UNIQUE (room_type_id, stay_date)
);

CREATE INDEX IF NOT EXISTS idx_hotel_nightly_inv_lookup
  ON bookkaro.hotel_nightly_inventory (room_type_id, stay_date);
