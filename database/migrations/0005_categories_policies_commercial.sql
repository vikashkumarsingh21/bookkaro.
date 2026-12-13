-- 0005_categories_policies_commercial.sql
-- Milestone 2: Launch categories, versioned forms, immutable policy versions, and commercial plan foundation.

CREATE TABLE IF NOT EXISTS bookkaro.categories (
  code text PRIMARY KEY,
  display_name text NOT NULL,
  booking_model text NOT NULL CHECK (
    booking_model IN (
      'NIGHTLY_ROOM_INVENTORY',
      'TABLE_SESSION_CAPACITY',
      'STAFF_INTERVAL_BUFFER',
      'DEFERRED_LATER'
    )
  ),
  is_launch_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO bookkaro.categories (code, display_name, booking_model, is_launch_active)
VALUES
  ('HOTEL_STAY', 'Hotels', 'NIGHTLY_ROOM_INVENTORY', true),
  ('RESTAURANT_TABLE', 'Restaurants', 'TABLE_SESSION_CAPACITY', true),
  ('SALON_APPOINTMENT', 'Salon & Spa', 'STAFF_INTERVAL_BUFFER', true),
  ('VEHICLE_CARE', 'Vehicle Care', 'DEFERRED_LATER', false),
  ('HEALTHCARE', 'Healthcare Appointments', 'DEFERRED_LATER', false),
  ('CAB_TAXI', 'Cab / Taxi', 'DEFERRED_LATER', false),
  ('EVENTS_BANQUET', 'Events & Banquet', 'DEFERRED_LATER', false),
  ('HOME_SERVICES', 'Home Services', 'DEFERRED_LATER', false),
  ('TRAVEL_TOURISM', 'Travel & Tourism', 'DEFERRED_LATER', false)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS bookkaro.category_form_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_code text NOT NULL REFERENCES bookkaro.categories(code),
  version integer NOT NULL CHECK (version >= 1),
  schema_contract jsonb NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'RETIRED')),
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (category_code, version)
);

-- Seed initial published v1 form contracts for the 3 launch categories (schema definitions only, no prices).
INSERT INTO bookkaro.category_form_versions (category_code, version, schema_contract, status, published_at)
VALUES
  (
    'HOTEL_STAY',
    1,
    '{"required": ["checkInDate", "checkOutDate", "roomTypeId", "roomCount", "adults"], "optional": ["children"], "dateKind": "LOCAL_CALENDAR_DATE"}'::jsonb,
    'PUBLISHED',
    now()
  ),
  (
    'RESTAURANT_TABLE',
    1,
    '{"required": ["reservationDate", "sessionId", "partySize"], "optional": ["seatingPreference"], "foodOrderingIncluded": false}'::jsonb,
    'PUBLISHED',
    now()
  ),
  (
    'SALON_APPOINTMENT',
    1,
    '{"required": ["serviceId", "appointmentDate", "appointmentTime"], "optional": ["staffPreference"], "staffPreferenceGuaranteedBeforeConfirm": false}'::jsonb,
    'PUBLISHED',
    now()
  )
ON CONFLICT (category_code, version) DO NOTHING;

CREATE TABLE IF NOT EXISTS bookkaro.policy_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NULL,
  category_code text NOT NULL REFERENCES bookkaro.categories(code),
  version integer NOT NULL CHECK (version >= 1),
  terms_json jsonb NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'RETIRED')),
  effective_range tstzrange NULL,
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_policy_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  UNIQUE (provider_id, category_code, version)
);

CREATE OR REPLACE FUNCTION bookkaro.prevent_published_policy_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = bookkaro, pg_catalog
AS $$
BEGIN
  IF OLD.status = 'PUBLISHED' AND (
    NEW.terms_json IS DISTINCT FROM OLD.terms_json OR
    NEW.category_code IS DISTINCT FROM OLD.category_code OR
    NEW.version IS DISTINCT FROM OLD.version
  ) THEN
    RAISE EXCEPTION 'Published policy_versions rows are immutable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_published_policy ON bookkaro.policy_versions;
CREATE TRIGGER trg_immutable_published_policy
  BEFORE UPDATE ON bookkaro.policy_versions
  FOR EACH ROW
  EXECUTE FUNCTION bookkaro.prevent_published_policy_mutation();

CREATE TABLE IF NOT EXISTS bookkaro.commercial_plan_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_code text NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  mode text NOT NULL CHECK (mode IN ('SUBSCRIPTION', 'COMMISSION')),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  entitlements jsonb NOT NULL DEFAULT '{}'::jsonb,
  calculation_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'RETIRED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_code, version)
);

CREATE TABLE IF NOT EXISTS bookkaro.provider_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  plan_version_id uuid NOT NULL REFERENCES bookkaro.commercial_plan_versions(id),
  effective_range tstzrange NOT NULL,
  accepted_at timestamptz NULL,
  rate_fraction numeric(7, 6) NULL CHECK (rate_fraction IS NULL OR (rate_fraction >= 0 AND rate_fraction <= 1)),
  subscription_minor bigint NULL CHECK (subscription_minor IS NULL OR subscription_minor >= 0),
  rules_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  EXCLUDE USING gist (provider_id WITH =, effective_range WITH &&) WHERE (status = 'ACTIVE')
);
