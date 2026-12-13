-- 0008_catalogue_shared_and_policies.sql
-- Milestone 3: Shared services, capacity_units, service_unit_eligibility, calendar_rules, and verification_cases.

CREATE TABLE IF NOT EXISTS bookkaro.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  category_code text NOT NULL REFERENCES bookkaro.categories(code),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  buffer_before_minutes integer NOT NULL DEFAULT 0 CHECK (buffer_before_minutes >= 0),
  buffer_after_minutes integer NOT NULL DEFAULT 0 CHECK (buffer_after_minutes >= 0),
  price_minor bigint NOT NULL CHECK (price_minor >= 0),
  price_kind text NOT NULL CHECK (price_kind IN ('FIXED', 'STARTING_FROM', 'ESTIMATE')),
  policy_version_id uuid NOT NULL REFERENCES bookkaro.policy_versions(id),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_service_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  UNIQUE (id, provider_id, branch_id)
);

CREATE TABLE IF NOT EXISTS bookkaro.capacity_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('STAFF', 'TABLE', 'ROOM_POOL')),
  label text NOT NULL,
  public_bio text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  schedule_version integer NOT NULL DEFAULT 1 CHECK (schedule_version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_unit_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  UNIQUE (id, provider_id, branch_id)
);

CREATE TABLE IF NOT EXISTS bookkaro.service_unit_eligibility (
  service_id uuid NOT NULL,
  capacity_unit_id uuid NOT NULL,
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service_id, capacity_unit_id),
  CONSTRAINT fk_elig_service
    FOREIGN KEY (service_id, provider_id, branch_id)
    REFERENCES bookkaro.services(id, provider_id, branch_id) ON DELETE CASCADE,
  CONSTRAINT fk_elig_unit
    FOREIGN KEY (capacity_unit_id, provider_id, branch_id)
    REFERENCES bookkaro.capacity_units(id, provider_id, branch_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookkaro.calendar_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  capacity_unit_id uuid NULL,
  rule_kind text NOT NULL CHECK (
    rule_kind IN ('WEEKLY_SHIFT', 'BREAK', 'DATE_EXCEPTION', 'CLOSURE', 'STAFF_LEAVE')
  ),
  weekly_local_rule jsonb NULL,
  exception_date date NULL,
  local_start time NULL,
  local_end time NULL,
  note text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_cal_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  CONSTRAINT fk_cal_unit_scoped
    FOREIGN KEY (capacity_unit_id, provider_id, branch_id)
    REFERENCES bookkaro.capacity_units(id, provider_id, branch_id)
);

CREATE TABLE IF NOT EXISTS bookkaro.verification_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  submitted_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  decision text NOT NULL DEFAULT 'PENDING' CHECK (
    decision IN ('PENDING', 'APPROVED', 'REJECTED', 'RESUBMIT_REQUIRED')
  ),
  reviewer_id uuid NULL REFERENCES bookkaro.profiles(id),
  reason text NULL,
  verification_scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_on date NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_verification_cases_provider
  ON bookkaro.verification_cases (provider_id, created_at DESC);
