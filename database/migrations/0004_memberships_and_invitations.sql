-- 0004_memberships_and_invitations.sql
-- Milestone 2: Scoped provider/branch memberships and single-use hashed staff invitations.

CREATE TABLE IF NOT EXISTS bookkaro.provider_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NULL,
  role text NOT NULL CHECK (role IN ('PROVIDER_OWNER', 'BRANCH_MANAGER', 'SERVICE_STAFF')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED')),
  created_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz NULL,
  revoked_by uuid NULL REFERENCES bookkaro.profiles(id),
  -- Composite FK ensures a branch-scoped membership belongs to the stated provider.
  CONSTRAINT fk_membership_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  -- Branch-scoped roles must carry an explicit branch_id; missing branch_id never grants provider-wide access.
  CONSTRAINT chk_membership_branch_scope CHECK (
    (role = 'PROVIDER_OWNER' AND branch_id IS NULL) OR
    (role IN ('BRANCH_MANAGER', 'SERVICE_STAFF') AND branch_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_provider_membership
  ON bookkaro.provider_memberships (user_id, provider_id, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS bookkaro.staff_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NULL,
  intended_phone_e164 text NULL,
  intended_email text NULL,
  role text NOT NULL CHECK (role IN ('BRANCH_MANAGER', 'SERVICE_STAFF')),
  token_sha256 text NOT NULL UNIQUE,
  invited_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NULL,
  consumed_by uuid NULL REFERENCES bookkaro.profiles(id),
  revoked_at timestamptz NULL,
  revoked_by uuid NULL REFERENCES bookkaro.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_invite_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  CONSTRAINT chk_invite_target CHECK (intended_phone_e164 IS NOT NULL OR intended_email IS NOT NULL),
  CONSTRAINT chk_invite_branch_required CHECK (branch_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_staff_invitations_provider
  ON bookkaro.staff_invitations (provider_id, created_at DESC);
