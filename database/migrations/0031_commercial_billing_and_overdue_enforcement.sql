-- 0031_commercial_billing_and_overdue_enforcement.sql
-- Step 2: Allow ONBOARDING_FEE line entries, OVERDUE/PAID invoice states, and due_at/paid_at tracking.

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'bookkaro.provider_invoices'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE bookkaro.provider_invoices DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE bookkaro.provider_invoices
  ADD CONSTRAINT provider_invoices_status_check CHECK (
    status IN ('DRAFT', 'ISSUED', 'OVERDUE', 'PAID', 'VOID')
  );

ALTER TABLE bookkaro.provider_invoices
  ADD COLUMN IF NOT EXISTS due_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS paid_by uuid NULL REFERENCES bookkaro.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_provider_invoices_overdue_scan
  ON bookkaro.provider_invoices (status, due_at)
  WHERE status IN ('ISSUED', 'OVERDUE');

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'bookkaro.financial_line_entries'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) LIKE '%line_type%'
        OR pg_get_constraintdef(oid) LIKE '%amount_minor%'
      )
  LOOP
    EXECUTE format('ALTER TABLE bookkaro.financial_line_entries DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE bookkaro.financial_line_entries
  ADD CONSTRAINT financial_line_entries_line_type_check CHECK (
    line_type IN (
      'SUBSCRIPTION_CHARGE',
      'COMMISSION_ACCRUAL',
      'ONBOARDING_FEE',
      'TAX_COMPONENT',
      'DEBIT_ADJUSTMENT',
      'CREDIT_ADJUSTMENT',
      'REVERSAL'
    )
  ),
  ADD CONSTRAINT financial_line_entries_sign_check CHECK (
    (
      line_type IN ('SUBSCRIPTION_CHARGE', 'COMMISSION_ACCRUAL', 'ONBOARDING_FEE', 'TAX_COMPONENT', 'DEBIT_ADJUSTMENT')
      AND amount_minor >= 0
    ) OR (
      line_type IN ('CREDIT_ADJUSTMENT', 'REVERSAL')
      AND amount_minor <= 0
    )
  );
