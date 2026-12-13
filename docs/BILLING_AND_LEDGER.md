# Billing, Ledger & Catch-Up Runbook (Milestone 7)

- **Exact Money & Rates**: INR paise (`bigint` / safe integer bounds) and 6-decimal `NUMERIC(7,6)` fractions (`8%` = `800 bps` = `0.080000`). BigInt `applyAgreedRounding` (`HALF_UP`, `HALF_EVEN`, `FLOOR`, `CEIL`) — zero floating-point arithmetic.
- **Ledger Sign Convention**: Positive `amount_minor` (`>= 0`) = charge/debit owed by provider; negative `amount_minor` (`<= 0`) = credit/reversal reducing balance.
- **Business Uniqueness**: `uq_fle_one_commission_per_booking` enforces one original `COMMISSION_ACCRUAL` per booking; `uq_fle_one_subscription_per_period` enforces one `SUBSCRIPTION_CHARGE` per period.
- **Worker Catch-Up**: `processBillingCatchUpBatch` uses `BILLING_LEDGER_CONSUMER` in `outbox_consumer_dedup` and `billing_consumer_checkpoints`, independent of notification consumers. Blocked events enter `billing_exceptions`.
