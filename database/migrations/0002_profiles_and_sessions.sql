-- 0002_profiles_and_sessions.sql
-- Milestone 2: Application profiles linked to auth.users, server-side revocation, and platform roles.

CREATE TABLE IF NOT EXISTS bookkaro.profiles (
  id uuid PRIMARY KEY, -- matches auth.users.id (Supabase Auth subject)
  display_name text NOT NULL DEFAULT '',
  locale text NOT NULL DEFAULT 'en-IN' CHECK (locale IN ('en-IN', 'hi-IN')),
  contact_preferences jsonb NOT NULL DEFAULT '{"marketingOptIn": false, "transactionalSms": true}'::jsonb,
  phone_e164 text NULL,
  phone_verified_at timestamptz NULL, -- populated only from trusted auth claims
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'DEACTIVATED')),
  revoked_before timestamptz NOT NULL DEFAULT to_timestamp(0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookkaro.platform_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  role text NOT NULL CHECK (
    role IN (
      'SALES_ONBOARDING',
      'VERIFICATION_ADMIN',
      'SUPPORT_AGENT',
      'FINANCE_ADMIN',
      'SUPER_ADMIN'
    )
  ),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED')),
  granted_by uuid NULL REFERENCES bookkaro.profiles(id),
  granted_reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz NULL,
  UNIQUE (user_id, role)
);

CREATE INDEX IF NOT EXISTS idx_platform_roles_user_active
  ON bookkaro.platform_roles (user_id)
  WHERE status = 'ACTIVE';
