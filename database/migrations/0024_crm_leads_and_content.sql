-- 0024_crm_leads_and_content.sql
-- Milestone 8: Unified onboarding/CRM leads, editorial content workflow, supported locations, and document expiry tasks.

CREATE TABLE IF NOT EXISTS bookkaro.crm_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_ref text NOT NULL UNIQUE,
  source text NOT NULL CHECK (source IN ('SELF_REGISTRATION', 'SALES_LEAD')),
  canonical_intake_key text NOT NULL UNIQUE,
  business_name text NOT NULL,
  category_code text NOT NULL REFERENCES bookkaro.categories(code),
  city text NOT NULL DEFAULT 'Patna',
  locality text NOT NULL DEFAULT '',
  contact_name text NOT NULL,
  contact_phone_e164 text NOT NULL,
  assigned_owner_id uuid NULL REFERENCES bookkaro.profiles(id),
  stage text NOT NULL DEFAULT 'CAPTURED' CHECK (
    stage IN ('CAPTURED', 'CONTACTED', 'DEMO', 'PROPOSAL', 'VERIFICATION', 'CONFIGURATION', 'LIVE')
  ),
  next_action text NULL,
  potential_duplicate_provider_id uuid NULL REFERENCES bookkaro.providers(id),
  converted_provider_id uuid NULL REFERENCES bookkaro.providers(id),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookkaro.crm_lead_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES bookkaro.crm_leads(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  activity_type text NOT NULL CHECK (activity_type IN ('STAGE_CHANGE', 'CALL_NOTE', 'FOLLOW_UP', 'CONVERSION', 'DUPLICATE_FLAG')),
  previous_stage text NULL,
  new_stage text NULL,
  notes text NOT NULL,
  due_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookkaro.supported_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_code text NOT NULL,
  city_name text NOT NULL,
  locality text NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  is_active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (city_code, locality)
);

INSERT INTO bookkaro.supported_locations (city_code, city_name, locality, timezone, is_active)
VALUES
  ('PATNA', 'Patna', 'Boring Road', 'Asia/Kolkata', true),
  ('PATNA', 'Patna', 'Fraser Road', 'Asia/Kolkata', true),
  ('PATNA', 'Patna', 'Kankarbagh', 'Asia/Kolkata', true)
ON CONFLICT (city_code, locality) DO NOTHING;

CREATE TABLE IF NOT EXISTS bookkaro.provider_document_expiry_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL,
  document_revision integer NOT NULL CHECK (document_revision >= 1),
  expiry_date date NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'SUPERSEDED', 'RENEWED', 'CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, expiry_date)
);

CREATE TABLE IF NOT EXISTS bookkaro.editorial_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_ref text NOT NULL UNIQUE,
  slug text NOT NULL,
  content_kind text NOT NULL CHECK (content_kind IN ('HELP', 'CATEGORY_LANDING', 'PROMOTION', 'PUBLIC_INFO')),
  locale text NOT NULL DEFAULT 'en-IN' CHECK (locale IN ('en-IN', 'hi-IN')),
  title text NOT NULL,
  sanitized_body text NOT NULL,
  conditions_disclosure text NULL,
  valid_from timestamptz NULL,
  valid_until timestamptz NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  author_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  reviewer_id uuid NULL REFERENCES bookkaro.profiles(id),
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (slug, locale, revision)
);

CREATE OR REPLACE VIEW bookkaro_public.published_content AS
SELECT
  id,
  content_ref,
  slug,
  content_kind,
  locale,
  title,
  sanitized_body,
  conditions_disclosure,
  valid_from,
  valid_until,
  published_at
FROM bookkaro.editorial_content
WHERE status = 'PUBLISHED'
  AND (valid_from IS NULL OR valid_from <= now())
  AND (valid_until IS NULL OR valid_until >= now());
