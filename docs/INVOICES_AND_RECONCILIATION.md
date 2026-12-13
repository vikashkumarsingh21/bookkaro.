# Invoices, Reconciliation & Overdue Rules (Milestone 7)

- **Issuer Identity**: Configured via `bookkaro.billing_issuer_configs` (never hardcoded to Axivon Technologies). Missing issuer or `tax_treatment = 'UNCONFIGURED'` blocks issuance while retaining unbilled entries.
- **Frozen Issued Snapshots**: `provider_invoices` freezes `issued_snapshot` on `DRAFT -> ISSUED`; `trg_immutable_issued_invoice` prevents monetary/identity edits.
- **Receipts & Allocations**: `provider_receipts` enforces `UNIQUE (payment_source, external_reference)` across the real payment source. Allocations lock receipt + invoices in canonical `id` order and preserve overpayments/unapplied funds without `Math.max(0, ...)` masking.
- **Adjustments & Disputes**: Support/providers may request adjustments or open `billing_disputes`; only `FINANCE_ADMIN`/`SUPER_ADMIN` (`aal2`) may approve/post linked entries, bounded by the original charge.
- **Overdue Handling**: Evaluates agreement `grace_rules` only; preserves confirmed bookings, fulfilment, and unrelated trust suspensions.
- **Deferred**: `FR-069` online payment gateways, platform wallets, payouts, and bank-account sync remain deferred.
