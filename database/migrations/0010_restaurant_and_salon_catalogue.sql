-- 0010_restaurant_and_salon_catalogue.sql
-- Milestone 3: Physical restaurant tables, dining session rules, and table-session eligibility.

CREATE TABLE IF NOT EXISTS bookkaro.restaurant_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  table_code text NOT NULL,
  label text NOT NULL,
  seating_capacity integer NOT NULL CHECK (seating_capacity >= 1),
  seating_zone text NOT NULL DEFAULT 'Main hall',
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_table_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  UNIQUE (id, provider_id, branch_id),
  UNIQUE (branch_id, table_code)
);

CREATE TABLE IF NOT EXISTS bookkaro.restaurant_session_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  label text NOT NULL,
  window_start time NOT NULL,
  window_end time NOT NULL,
  crosses_midnight boolean NOT NULL DEFAULT false,
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  turnover_minutes integer NOT NULL DEFAULT 0 CHECK (turnover_minutes >= 0),
  min_party_size integer NOT NULL CHECK (min_party_size >= 1),
  max_party_size integer NOT NULL CHECK (max_party_size >= min_party_size),
  reservation_charge_minor bigint NOT NULL DEFAULT 0 CHECK (reservation_charge_minor >= 0),
  min_spend_minor bigint NULL CHECK (min_spend_minor IS NULL OR min_spend_minor >= 0),
  date_exceptions jsonb NOT NULL DEFAULT '[]'::jsonb,
  policy_version_id uuid NOT NULL REFERENCES bookkaro.policy_versions(id),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_session_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  UNIQUE (id, provider_id, branch_id)
);

CREATE TABLE IF NOT EXISTS bookkaro.restaurant_session_table_eligibility (
  session_rule_id uuid NOT NULL,
  table_id uuid NOT NULL,
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY (session_rule_id, table_id),
  CONSTRAINT fk_rst_session
    FOREIGN KEY (session_rule_id, provider_id, branch_id)
    REFERENCES bookkaro.restaurant_session_rules(id, provider_id, branch_id) ON DELETE CASCADE,
  CONSTRAINT fk_rst_table
    FOREIGN KEY (table_id, provider_id, branch_id)
    REFERENCES bookkaro.restaurant_tables(id, provider_id, branch_id) ON DELETE CASCADE
);
