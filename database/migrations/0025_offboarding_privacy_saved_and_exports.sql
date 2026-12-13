-- 0025_offboarding_privacy_saved_and_exports.sql
-- Milestone 8: Provider offboarding/closure, privacy consents/requests, saved providers, export jobs, and minimal analytics telemetry.

CREATE TABLE IF NOT EXISTS bookkaro.provider_offboarding_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offboarding_ref text NOT NULL UNIQUE,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'INITIATED' CHECK (status IN ('INITIATED', 'RESOLVING', 'FINALIZED', 'CANCELLED')),
  initiated_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  reason text NOT NULL,
  obligations_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  retained_obligation_authority text NULL,
  finalized_by uuid NULL REFERENCES bookkaro.profiles(id),
  finalized_at timestamptz NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookkaro.privacy_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  purpose text NOT NULL CHECK (purpose IN ('ESSENTIAL_BOOKING', 'MARKETING_UPDATES', 'ANALYTICS_TELEMETRY')),
  consent_version text NOT NULL,
  granted boolean NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz NULL
);

CREATE TABLE IF NOT EXISTS bookkaro.privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_ref text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  request_type text NOT NULL CHECK (request_type IN ('ACCESS_EXPORT', 'DELETION')),
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'IN_REVIEW', 'COMPLETED', 'REJECTED')),
  retention_notes text NULL,
  reviewed_by uuid NULL REFERENCES bookkaro.profiles(id),
  completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookkaro.customer_saved_providers (
  customer_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, provider_id)
);

CREATE TABLE IF NOT EXISTS bookkaro.export_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  export_ref text NOT NULL UNIQUE,
  requested_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  provider_id uuid NULL REFERENCES bookkaro.providers(id),
  branch_id uuid NULL,
  report_kind text NOT NULL CHECK (report_kind IN ('FINANCE_SUMMARY', 'BOOKING_OPERATIONS', 'CRM_LEADS', 'AUDIT_LOG')),
  filters_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  cutoff_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'READY' CHECK (status IN ('QUEUED', 'PROCESSING', 'READY', 'FAILED', 'EXPIRED')),
  object_key text NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Minimal opaque search-session telemetry (no phones, OTPs, tokens, or raw addresses).
CREATE TABLE IF NOT EXISTS bookkaro.search_session_telemetry (
  session_id uuid PRIMARY KEY,
  city text NOT NULL,
  category_code text NULL,
  is_synthetic boolean NOT NULL DEFAULT false,
  submitted_booking_id uuid NULL REFERENCES bookkaro.bookings(id),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

-- RLS for private customer/ops tables
ALTER TABLE bookkaro.privacy_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.customer_saved_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.export_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS privacy_consents_own ON bookkaro.privacy_consents;
CREATE POLICY privacy_consents_own ON bookkaro.privacy_consents
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS privacy_requests_own ON bookkaro.privacy_requests;
CREATE POLICY privacy_requests_own ON bookkaro.privacy_requests
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS saved_providers_own ON bookkaro.customer_saved_providers;
CREATE POLICY saved_providers_own ON bookkaro.customer_saved_providers
  FOR ALL USING (customer_id = auth.uid()) WITH CHECK (customer_id = auth.uid());

DROP POLICY IF EXISTS export_jobs_requester ON bookkaro.export_jobs;
CREATE POLICY export_jobs_requester ON bookkaro.export_jobs
  FOR SELECT USING (requested_by = auth.uid());
