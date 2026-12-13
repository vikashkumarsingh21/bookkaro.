-- 0022_financial_ledger_and_invoices.sql
-- Milestone 7: Immutable financial line entries, subscription period obligations, and provider invoices.
-- Sign convention:
--   Positive amount_minor (> 0): charge / debit owed by provider to BOOKKARO.
--   Negative amount_minor (< 0): credit / reversal reducing provider balance.

CREATE TABLE IF NOT EXISTS bookkaro.provider_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_ref text NOT NULL UNIQUE,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  agreement_id uuid NOT NULL REFERENCES bookkaro.provider_agreements(id) ON DELETE RESTRICT,
  plan_version_id uuid NOT NULL REFERENCES bookkaro.commercial_plan_versions(id) ON DELETE RESTRICT,
  issuer_config_id uuid NULL REFERENCES bookkaro.billing_issuer_configs(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('SUBSCRIPTION', 'COMMISSION', 'ADJUSTMENT_SUPPLEMENTAL')),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  billing_timezone text NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  cutoff_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ISSUED', 'VOID')),
  subtotal_minor bigint NOT NULL DEFAULT 0,
  tax_minor bigint NOT NULL DEFAULT 0,
  total_minor bigint NOT NULL DEFAULT 0,
  due_date date NULL,
  issued_snapshot jsonb NULL,
  issued_at timestamptz NULL,
  issued_by uuid NULL REFERENCES bookkaro.profiles(id),
  void_reason text NULL,
  voided_at timestamptz NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end > period_start),
  UNIQUE (id, provider_id, currency)
);

CREATE OR REPLACE FUNCTION bookkaro.prevent_issued_invoice_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = bookkaro, pg_catalog
AS $$
BEGIN
  IF OLD.status = 'ISSUED' AND (
    NEW.subtotal_minor IS DISTINCT FROM OLD.subtotal_minor OR
    NEW.tax_minor IS DISTINCT FROM OLD.tax_minor OR
    NEW.total_minor IS DISTINCT FROM OLD.total_minor OR
    NEW.currency IS DISTINCT FROM OLD.currency OR
    NEW.invoice_ref IS DISTINCT FROM OLD.invoice_ref OR
    NEW.issued_snapshot IS DISTINCT FROM OLD.issued_snapshot OR
    NEW.period_start IS DISTINCT FROM OLD.period_start OR
    NEW.period_end IS DISTINCT FROM OLD.period_end
  ) THEN
    RAISE EXCEPTION 'Issued provider_invoices monetary and identity fields are immutable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_issued_invoice ON bookkaro.provider_invoices;
CREATE TRIGGER trg_immutable_issued_invoice
  BEFORE UPDATE ON bookkaro.provider_invoices
  FOR EACH ROW
  EXECUTE FUNCTION bookkaro.prevent_issued_invoice_mutation();

CREATE TABLE IF NOT EXISTS bookkaro.billing_period_obligations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  agreement_id uuid NOT NULL REFERENCES bookkaro.provider_agreements(id) ON DELETE RESTRICT,
  plan_version_id uuid NOT NULL REFERENCES bookkaro.commercial_plan_versions(id) ON DELETE RESTRICT,
  period_key text NOT NULL,
  billing_timezone text NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  kind text NOT NULL CHECK (kind IN ('SUBSCRIPTION', 'COMMISSION')),
  invoice_id uuid NULL REFERENCES bookkaro.provider_invoices(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, agreement_id, plan_version_id, period_key, kind)
);

CREATE TABLE IF NOT EXISTS bookkaro.financial_line_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_ref text NOT NULL UNIQUE,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  line_type text NOT NULL CHECK (
    line_type IN (
      'SUBSCRIPTION_CHARGE',
      'COMMISSION_ACCRUAL',
      'TAX_COMPONENT',
      'DEBIT_ADJUSTMENT',
      'CREDIT_ADJUSTMENT',
      'REVERSAL'
    )
  ),
  amount_minor bigint NOT NULL,
  booking_id uuid NULL REFERENCES bookkaro.bookings(id) ON DELETE RESTRICT,
  agreement_id uuid NOT NULL REFERENCES bookkaro.provider_agreements(id) ON DELETE RESTRICT,
  plan_version_id uuid NOT NULL REFERENCES bookkaro.commercial_plan_versions(id) ON DELETE RESTRICT,
  source_event_id uuid NULL REFERENCES bookkaro.outbox_events(id) ON DELETE RESTRICT,
  source_operation_key text NOT NULL,
  completion_version integer NULL,
  final_bill_version integer NULL,
  eligible_base_minor bigint NULL CHECK (eligible_base_minor IS NULL OR eligible_base_minor >= 0),
  component_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  rate_fraction numeric(7, 6) NULL CHECK (rate_fraction IS NULL OR (rate_fraction >= 0 AND rate_fraction <= 1)),
  rounding_rule jsonb NOT NULL DEFAULT '{}'::jsonb,
  calculation_version text NOT NULL DEFAULT 'v1',
  original_entry_id uuid NULL REFERENCES bookkaro.financial_line_entries(id) ON DELETE RESTRICT,
  period_key text NULL,
  assigned_invoice_id uuid NULL,
  actor_id uuid NULL REFERENCES bookkaro.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_fle_invoice_scoped
    FOREIGN KEY (assigned_invoice_id, provider_id, currency)
    REFERENCES bookkaro.provider_invoices(id, provider_id, currency),
  CHECK (
    (line_type IN ('SUBSCRIPTION_CHARGE', 'COMMISSION_ACCRUAL', 'TAX_COMPONENT', 'DEBIT_ADJUSTMENT') AND amount_minor >= 0) OR
    (line_type IN ('CREDIT_ADJUSTMENT', 'REVERSAL') AND amount_minor <= 0)
  )
);

-- Business uniqueness: at most ONE original commission accrual per booking (survives short HTTP idempotency window).
CREATE UNIQUE INDEX IF NOT EXISTS uq_fle_one_commission_per_booking
  ON bookkaro.financial_line_entries (booking_id)
  WHERE line_type = 'COMMISSION_ACCRUAL' AND booking_id IS NOT NULL;

-- Business uniqueness: unique effect per source_operation_key + line_type.
CREATE UNIQUE INDEX IF NOT EXISTS uq_fle_source_op_line_type
  ON bookkaro.financial_line_entries (source_operation_key, line_type);

-- Business uniqueness: one subscription charge per provider/agreement/period.
CREATE UNIQUE INDEX IF NOT EXISTS uq_fle_one_subscription_per_period
  ON bookkaro.financial_line_entries (provider_id, agreement_id, period_key)
  WHERE line_type = 'SUBSCRIPTION_CHARGE' AND period_key IS NOT NULL;

CREATE OR REPLACE FUNCTION bookkaro.protect_financial_line_immutability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = bookkaro, pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'financial_line_entries are append-only and cannot be deleted';
  END IF;

  IF OLD.amount_minor IS DISTINCT FROM NEW.amount_minor OR
     OLD.line_type IS DISTINCT FROM NEW.line_type OR
     OLD.provider_id IS DISTINCT FROM NEW.provider_id OR
     OLD.currency IS DISTINCT FROM NEW.currency OR
     OLD.booking_id IS DISTINCT FROM NEW.booking_id OR
     OLD.agreement_id IS DISTINCT FROM NEW.agreement_id OR
     OLD.rate_fraction IS DISTINCT FROM NEW.rate_fraction OR
     OLD.eligible_base_minor IS DISTINCT FROM OLD.eligible_base_minor THEN
    RAISE EXCEPTION 'financial_line_entries monetary and identity fields are immutable';
  END IF;

  -- Once assigned to an invoice, it cannot be reassigned to another invoice.
  IF OLD.assigned_invoice_id IS NOT NULL AND NEW.assigned_invoice_id IS DISTINCT FROM OLD.assigned_invoice_id THEN
    RAISE EXCEPTION 'financial_line_entries cannot be reassigned once linked to an invoice';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_financial_line_immutability ON bookkaro.financial_line_entries;
CREATE TRIGGER trg_protect_financial_line_immutability
  BEFORE UPDATE OR DELETE ON bookkaro.financial_line_entries
  FOR EACH ROW
  EXECUTE FUNCTION bookkaro.protect_financial_line_immutability();
