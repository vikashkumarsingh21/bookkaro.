-- 0023_receipts_reconciliation_and_rls.sql
-- Milestone 7: Provider receipts, allocations, linked financial adjustments, billing disputes, and RLS.

CREATE TABLE IF NOT EXISTS bookkaro.provider_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_ref text NOT NULL UNIQUE,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  payment_source text NOT NULL CHECK (payment_source IN ('BANK_NEFT_IMPS', 'UPI_SETTLEMENT', 'OFFLINE_CHEQUE', 'MANUAL_FINANCE_ENTRY')),
  external_reference text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  received_at timestamptz NOT NULL,
  recorded_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  verified_by uuid NULL REFERENCES bookkaro.profiles(id),
  verified_at timestamptz NULL,
  evidence_object_key text NULL,
  reconciliation_state text NOT NULL DEFAULT 'REPORTED' CHECK (
    reconciliation_state IN ('REPORTED', 'VERIFIED', 'PARTIALLY_ALLOCATED', 'FULLY_ALLOCATED', 'DISPUTED_CONFLICT')
  ),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Global uniqueness against real payment source prevents rebinding an external transfer to another provider.
  UNIQUE (payment_source, external_reference),
  UNIQUE (id, provider_id, currency)
);

CREATE TABLE IF NOT EXISTS bookkaro.receipt_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  provider_id uuid NOT NULL,
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  allocated_minor bigint NOT NULL CHECK (allocated_minor <> 0),
  allocation_kind text NOT NULL DEFAULT 'ALLOCATION' CHECK (allocation_kind IN ('ALLOCATION', 'REVERSAL')),
  reversed_allocation_id uuid NULL REFERENCES bookkaro.receipt_allocations(id),
  operation_key text NOT NULL UNIQUE,
  actor_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  reason text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_ra_receipt_scoped
    FOREIGN KEY (receipt_id, provider_id, currency)
    REFERENCES bookkaro.provider_receipts(id, provider_id, currency),
  CONSTRAINT fk_ra_invoice_scoped
    FOREIGN KEY (invoice_id, provider_id, currency)
    REFERENCES bookkaro.provider_invoices(id, provider_id, currency)
);

CREATE TABLE IF NOT EXISTS bookkaro.financial_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_ref text NOT NULL UNIQUE,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  invoice_id uuid NULL REFERENCES bookkaro.provider_invoices(id) ON DELETE RESTRICT,
  original_entry_id uuid NULL REFERENCES bookkaro.financial_line_entries(id) ON DELETE RESTRICT,
  ticket_id uuid NULL REFERENCES bookkaro.support_tickets(id) ON DELETE RESTRICT,
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('DEBIT_ADJUSTMENT', 'CREDIT_ADJUSTMENT', 'REVERSAL')),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'APPROVED_POSTED', 'REJECTED')),
  requested_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  approved_by uuid NULL REFERENCES bookkaro.profiles(id),
  posted_entry_id uuid NULL REFERENCES bookkaro.financial_line_entries(id),
  operation_key text NOT NULL UNIQUE,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookkaro.billing_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_ref text NOT NULL UNIQUE,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES bookkaro.provider_invoices(id) ON DELETE RESTRICT,
  entry_id uuid NULL REFERENCES bookkaro.financial_line_entries(id) ON DELETE RESTRICT,
  support_ticket_id uuid NULL REFERENCES bookkaro.support_tickets(id) ON DELETE RESTRICT,
  opened_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  reason text NOT NULL,
  within_contractual_window boolean NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED_ADJUSTED', 'RESOLVED_UPHELD', 'CLOSED')),
  resolution_action_ref text NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS on all Milestone 7 financial tables (no browser direct writes).
ALTER TABLE bookkaro.provider_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.financial_line_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.provider_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.provider_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.receipt_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.financial_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.billing_disputes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS provider_agreements_scoped_read ON bookkaro.provider_agreements;
CREATE POLICY provider_agreements_scoped_read ON bookkaro.provider_agreements
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM bookkaro.provider_memberships pm
      WHERE pm.provider_id = provider_agreements.provider_id
        AND pm.user_id = auth.uid()
        AND pm.status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS provider_invoices_scoped_read ON bookkaro.provider_invoices;
CREATE POLICY provider_invoices_scoped_read ON bookkaro.provider_invoices
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM bookkaro.provider_memberships pm
      WHERE pm.provider_id = provider_invoices.provider_id
        AND pm.user_id = auth.uid()
        AND pm.status = 'ACTIVE'
        AND pm.role IN ('PROVIDER_OWNER', 'BRANCH_MANAGER')
    )
  );

DROP POLICY IF EXISTS financial_entries_scoped_read ON bookkaro.financial_line_entries;
CREATE POLICY financial_entries_scoped_read ON bookkaro.financial_line_entries
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM bookkaro.provider_memberships pm
      WHERE pm.provider_id = financial_line_entries.provider_id
        AND pm.user_id = auth.uid()
        AND pm.status = 'ACTIVE'
        AND pm.role IN ('PROVIDER_OWNER', 'BRANCH_MANAGER')
    )
  );

DROP POLICY IF EXISTS provider_receipts_scoped_read ON bookkaro.provider_receipts;
CREATE POLICY provider_receipts_scoped_read ON bookkaro.provider_receipts
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM bookkaro.provider_memberships pm
      WHERE pm.provider_id = provider_receipts.provider_id
        AND pm.user_id = auth.uid()
        AND pm.status = 'ACTIVE'
        AND pm.role IN ('PROVIDER_OWNER', 'BRANCH_MANAGER')
    )
  );

DROP POLICY IF EXISTS billing_disputes_scoped_read ON bookkaro.billing_disputes;
CREATE POLICY billing_disputes_scoped_read ON bookkaro.billing_disputes
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM bookkaro.provider_memberships pm
      WHERE pm.provider_id = billing_disputes.provider_id
        AND pm.user_id = auth.uid()
        AND pm.status = 'ACTIVE'
    )
  );
