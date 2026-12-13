# Financial Integrity Results (Milestone 12)

- **Environment**: Local Windows workspace (`psql`/`DATABASE_URL` absent).
- **Date**: 2026-12-12
- **Execution Status**:
  - Exact BigInt/paise commission math (`150000 × 0.080000 = 12000`), rate normalization, mode-change preservation, overpayment visibility, and CSV formula neutralization (`milestone7-commercial-billing.test.ts`): **PASS**
  - Live PostgreSQL overlapping-agreement exclusion (`23P01`), `uq_fle_one_commission_per_booking` (`23505`), and concurrent receipt allocation: **`BLOCKED_BY_CONFIG`** (requires live `DATABASE_URL`).
  - Live invoice issuance (`FR-064`, `FR-066`): **`BLOCKED`** (requires approved `billing_issuer_configs` legal identity and non-`UNCONFIGURED` tax treatment).
