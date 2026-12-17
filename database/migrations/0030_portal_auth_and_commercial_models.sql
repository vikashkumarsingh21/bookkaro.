-- 0030_portal_auth_and_commercial_models.sql
-- Step 1: Provider applications, 72-hour single-use activation tokens, portal credentials, and commercial model columns.

ALTER TABLE bookkaro.providers
  DROP CONSTRAINT IF EXISTS providers_status_check;

ALTER TABLE bookkaro.providers
  ADD CONSTRAINT providers_status_check CHECK (
    status IN (
      'DRAFT',
      'VERIFICATION_REVIEW',
      'APPROVED_AWAITING_ACTIVATION',
      'APPROVED',
      'ACTIVE',
      'PUBLISHED',
      'SUSPENDED',
      'REJECTED',
      'DEACTIVATED'
    )
  );

ALTER TABLE bookkaro.platform_roles
  DROP CONSTRAINT IF EXISTS platform_roles_role_check;

ALTER TABLE bookkaro.platform_roles
  ADD CONSTRAINT platform_roles_role_check CHECK (
    role IN (
      'SALES_ONBOARDING',
      'VERIFICATION_ADMIN',
      'SUPPORT_AGENT',
      'FINANCE_ADMIN',
      'ADMIN',
      'SUPER_ADMIN'
    )
  );

CREATE TABLE IF NOT EXISTS bookkaro.provider_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_ref text NOT NULL UNIQUE,
  business_name text NOT NULL,
  owner_name text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL UNIQUE,
  city text NOT NULL DEFAULT 'Patna',
  category text NOT NULL CHECK (category IN ('HOTELS', 'RESTAURANTS', 'SALON_SPA')),
  locality text NOT NULL,
  full_address text NOT NULL,
  gst_number text NULL,
  udyam_number text NULL,
  fssai_number text NULL,
  status text NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (
    status IN ('PENDING_REVIEW', 'APPROVED_AWAITING_ACTIVATION', 'ACTIVATED', 'REJECTED')
  ),
  rejection_reason text NULL,
  reviewed_by uuid NULL REFERENCES bookkaro.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz NULL,
  provider_id uuid NULL REFERENCES bookkaro.providers(id) ON DELETE SET NULL,
  branch_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_provider_applications_status
  ON bookkaro.provider_applications (status, created_at DESC);

CREATE TABLE IF NOT EXISTS bookkaro.provider_activation_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES bookkaro.provider_applications(id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE CASCADE,
  email text NOT NULL,
  token_sha256 text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '72 hours'),
  consumed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_provider_activation_tokens_lookup
  ON bookkaro.provider_activation_tokens (token_sha256)
  WHERE consumed_at IS NULL;

CREATE TABLE IF NOT EXISTS bookkaro.portal_credentials (
  user_id uuid PRIMARY KEY REFERENCES bookkaro.profiles(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (
    status IN ('ACTIVE', 'PENDING_ACTIVATION', 'SUSPENDED', 'REJECTED')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE bookkaro.provider_agreements
  ADD COLUMN IF NOT EXISTS model_type text NULL CHECK (model_type IN ('SUBSCRIPTION', 'COMMISSION')),
  ADD COLUMN IF NOT EXISTS subscription_tier text NULL CHECK (
    subscription_tier IN ('FREE_TRIAL', 'BASIC_499', 'BUSINESS_PRO_999')
  ),
  ADD COLUMN IF NOT EXISTS monthly_fee_minor bigint NULL CHECK (monthly_fee_minor IS NULL OR monthly_fee_minor >= 0),
  ADD COLUMN IF NOT EXISTS commission_rate_bps integer NULL CHECK (
    commission_rate_bps IS NULL OR (commission_rate_bps >= 0 AND commission_rate_bps <= 10000)
  ),
  ADD COLUMN IF NOT EXISTS onboarding_fee_minor bigint NOT NULL DEFAULT 0 CHECK (onboarding_fee_minor >= 0),
  ADD COLUMN IF NOT EXISTS grace_period_days integer NOT NULL DEFAULT 7 CHECK (grace_period_days >= 0),
  ADD COLUMN IF NOT EXISTS billing_status text NOT NULL DEFAULT 'ACTIVE' CHECK (
    billing_status IN ('ACTIVE', 'GRACE_PERIOD', 'PAUSED_OVERDUE')
  );

ALTER TABLE bookkaro.provider_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.provider_activation_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.portal_credentials ENABLE ROW LEVEL SECURITY;
