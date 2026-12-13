-- 0006_documents_media_and_audit.sql
-- Milestone 2: Private verification documents, separate public media, append-only audit log, and idempotency.

CREATE TABLE IF NOT EXISTS bookkaro.provider_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NULL,
  document_purpose text NOT NULL CHECK (
    document_purpose IN ('BUSINESS_REGISTRATION', 'TAX_PROOF', 'CATEGORY_LICENCE', 'ADDRESS_PROOF')
  ),
  private_object_key text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  sha256_hex text NULL,
  upload_status text NOT NULL DEFAULT 'PENDING_UPLOAD' CHECK (
    upload_status IN ('PENDING_UPLOAD', 'UPLOADED_UNVERIFIED', 'VALIDATED', 'REJECTED', 'QUARANTINED')
  ),
  review_status text NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (
    review_status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED')
  ),
  uploaded_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  reviewer_id uuid NULL REFERENCES bookkaro.profiles(id),
  expires_on date NULL,
  retention_until timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_doc_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  UNIQUE (id, provider_id)
);

CREATE TABLE IF NOT EXISTS bookkaro.public_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NULL,
  public_object_key text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 5242880),
  alt_text text NOT NULL DEFAULT '',
  is_approved boolean NOT NULL DEFAULT false,
  uploaded_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_media_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id)
);

CREATE TABLE IF NOT EXISTS bookkaro.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NULL REFERENCES bookkaro.profiles(id),
  actor_role text NOT NULL,
  provider_id uuid NULL REFERENCES bookkaro.providers(id),
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  correlation_id text NOT NULL,
  redacted_before jsonb NULL,
  redacted_after jsonb NULL,
  reason text NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_provider_time
  ON bookkaro.audit_events (provider_id, occurred_at DESC);

CREATE OR REPLACE FUNCTION bookkaro.prevent_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = bookkaro, pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'bookkaro.audit_events is append-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_no_update ON bookkaro.audit_events;
CREATE TRIGGER trg_audit_no_update
  BEFORE UPDATE OR DELETE ON bookkaro.audit_events
  FOR EACH ROW
  EXECUTE FUNCTION bookkaro.prevent_audit_mutation();

CREATE TABLE IF NOT EXISTS bookkaro.idempotency_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  operation text NOT NULL,
  idempotency_key text NOT NULL,
  payload_hash text NOT NULL,
  resource_id uuid NULL,
  status text NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
  response_code integer NULL,
  response_snapshot jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  retention_until timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  UNIQUE (principal_id, operation, idempotency_key)
);
