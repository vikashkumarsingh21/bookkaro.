-- 0021_commercial_plans_and_agreements.sql
-- Milestone 7: Versioned commercial plans, provider agreements, issuer configs, and billing checkpoints/exceptions.

ALTER TABLE bookkaro.commercial_plan_versions
  ADD COLUMN IF NOT EXISTS billing_period_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS rounding_rules jsonb NOT NULL DEFAULT '{"mode":"HALF_UP","scale":0,"stage":"PER_BOOKING"}'::jsonb,
  ADD COLUMN IF NOT EXISTS tax_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS published_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS published_by uuid NULL REFERENCES bookkaro.profiles(id);

CREATE OR REPLACE FUNCTION bookkaro.prevent_published_plan_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = bookkaro, pg_catalog
AS $$
BEGIN
  IF OLD.status = 'PUBLISHED' AND (
    NEW.plan_code IS DISTINCT FROM OLD.plan_code OR
    NEW.version IS DISTINCT FROM OLD.version OR
    NEW.mode IS DISTINCT FROM OLD.mode OR
    NEW.currency IS DISTINCT FROM OLD.currency OR
    NEW.entitlements IS DISTINCT FROM OLD.entitlements OR
    NEW.calculation_rules IS DISTINCT FROM OLD.calculation_rules OR
    NEW.billing_period_rules IS DISTINCT FROM OLD.billing_period_rules OR
    NEW.rounding_rules IS DISTINCT FROM OLD.rounding_rules OR
    NEW.tax_rules IS DISTINCT FROM OLD.tax_rules
  ) THEN
    RAISE EXCEPTION 'Published commercial_plan_versions rows are immutable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_published_plan ON bookkaro.commercial_plan_versions;
CREATE TRIGGER trg_immutable_published_plan
  BEFORE UPDATE ON bookkaro.commercial_plan_versions
  FOR EACH ROW
  EXECUTE FUNCTION bookkaro.prevent_published_plan_mutation();

ALTER TABLE bookkaro.provider_agreements
  ADD COLUMN IF NOT EXISTS currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  ADD COLUMN IF NOT EXISTS accepted_by_user_id uuid NULL REFERENCES bookkaro.profiles(id),
  ADD COLUMN IF NOT EXISTS acceptance_method text NULL CHECK (
    acceptance_method IS NULL OR acceptance_method IN ('PROVIDER_PORTAL', 'OFFLINE_SIGNED_DOCUMENT')
  ),
  ADD COLUMN IF NOT EXISTS acceptance_evidence_ref text NULL,
  ADD COLUMN IF NOT EXISTS terms_version text NULL,
  ADD COLUMN IF NOT EXISTS grace_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS scheduled_from_agreement_id uuid NULL REFERENCES bookkaro.provider_agreements(id),
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_provider_agreements_active_range
  ON bookkaro.provider_agreements USING gist (provider_id, effective_range)
  WHERE status = 'ACTIVE';

-- Configured BOOKKARO marketplace issuer identity (never hardcoded to Axivon Technologies).
CREATE TABLE IF NOT EXISTS bookkaro.billing_issuer_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  config_code text NOT NULL UNIQUE,
  legal_name text NOT NULL,
  trade_name text NOT NULL,
  registered_address text NOT NULL,
  tax_registration_id text NULL,
  tax_treatment text NOT NULL CHECK (tax_treatment IN ('TAXABLE', 'EXEMPT', 'ZERO_RATED', 'UNCONFIGURED')),
  tax_rate_fraction numeric(7, 6) NULL CHECK (tax_rate_fraction IS NULL OR (tax_rate_fraction >= 0 AND tax_rate_fraction <= 1)),
  invoice_number_prefix text NOT NULL,
  dispute_window_days integer NOT NULL CHECK (dispute_window_days >= 1),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Separate billing consumer checkpoint (independent from notification consumer progress).
CREATE TABLE IF NOT EXISTS bookkaro.billing_consumer_checkpoints (
  consumer_name text PRIMARY KEY,
  last_event_created_at timestamptz NULL,
  last_outbox_event_id uuid NULL REFERENCES bookkaro.outbox_events(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Actionable queue for blocked / unresolvable completion events or late-billing exceptions.
CREATE TABLE IF NOT EXISTS bookkaro.billing_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  booking_id uuid NULL REFERENCES bookkaro.bookings(id) ON DELETE RESTRICT,
  outbox_event_id uuid NULL REFERENCES bookkaro.outbox_events(id) ON DELETE RESTRICT,
  exception_code text NOT NULL,
  details text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REPROCESSED', 'WAIVED', 'RESOLVED')),
  resolution_notes text NULL,
  resolved_by uuid NULL REFERENCES bookkaro.profiles(id),
  resolved_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_billing_exceptions_open_event
  ON bookkaro.billing_exceptions (outbox_event_id, exception_code)
  WHERE outbox_event_id IS NOT NULL AND status = 'OPEN';
