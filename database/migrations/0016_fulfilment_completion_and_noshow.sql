-- 0016_fulfilment_completion_and_noshow.sql
-- Milestone 5: Typed category fulfilment events, evidence references, and final-bill review.

CREATE TABLE IF NOT EXISTS bookkaro.booking_fulfilment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL,
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  category_code text NOT NULL REFERENCES bookkaro.categories(code),
  event_kind text NOT NULL CHECK (
    event_kind IN (
      'HOTEL_ARRIVAL',
      'HOTEL_CHECKOUT',
      'RESTAURANT_ATTENDANCE',
      'RESTAURANT_VISIT_END',
      'SALON_COMPLETION_EVIDENCE'
    )
  ),
  event_time timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  evidence_document_id uuid NULL,
  exception_ticket_id uuid NULL,
  notes text NOT NULL DEFAULT '',
  CONSTRAINT fk_fulfil_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id),
  CONSTRAINT fk_fulfil_doc_scoped
    FOREIGN KEY (evidence_document_id, provider_id)
    REFERENCES bookkaro.provider_documents(id, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_fulfilment_booking
  ON bookkaro.booking_fulfilment_events (booking_id, event_time ASC);

CREATE TABLE IF NOT EXISTS bookkaro.booking_final_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE,
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  original_estimate_minor bigint NOT NULL CHECK (original_estimate_minor >= 0),
  final_amount_minor bigint NOT NULL CHECK (final_amount_minor >= 0),
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  adjustment_reason text NULL,
  customer_acknowledged_at timestamptz NULL,
  customer_bill_approved_at timestamptz NULL,
  bill_approval_version integer NOT NULL DEFAULT 1 CHECK (bill_approval_version >= 1),
  provider_reported_paid_minor bigint NULL CHECK (provider_reported_paid_minor IS NULL OR provider_reported_paid_minor >= 0),
  payment_report_label text NOT NULL DEFAULT 'PROVIDER_REPORTED_NOT_GATEWAY_VERIFIED',
  exception_ticket_id uuid NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_bill_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id)
);
