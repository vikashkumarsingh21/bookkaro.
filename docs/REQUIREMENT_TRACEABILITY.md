# BOOKKARO Requirement Traceability (Milestone 8)

Full 103-row register (79 FRs + 24 NFRs per `BOOKKARO_SRS_v1_0.pdf`) is maintained in [requirements.csv](requirements.csv).

| Requirement IDs | Scope | Priority | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `FR-005`, `FR-006`, `FR-007`, `FR-013` | Staff entitlements, privacy consents/requests, provider onboarding | `Must` | **Implemented (Code, SQL, Unit Tests)** | Live DB concurrency `NOT RUN` locally |
| `FR-022` | Idempotent saved providers list | `Should` | **Implemented (Code, SQL)** | `customer_saved_providers` + `toggleSavedProvider` |
| `FR-051`, `FR-052`, `FR-053`, `FR-055`, `FR-056`, `FR-058` | Unified CRM/onboarding, exact-revision verification, config, offboarding/closure | `Must` | **Implemented (Code, SQL, Unit Tests)** | Live DB concurrency `NOT RUN` locally |
| `FR-057` | Draft/review/publish editorial workflow with HTML sanitization | `Should` | **Implemented (Code, SQL, Unit Tests)** | Promotion disclosures enforced |
| `FR-067`, `FR-068` | Operational read-model metrics & scoped CSV exports | `Must` / `Should` | **Implemented (Code, SQL, Unit Tests)** | Missing telemetry marked `UNAVAILABLE` |
| `FR-078` | English/Hindi core localization | `Should` | **Partial (Fallback Implemented)** | Human translation review pending |
| `FR-079` | Public SEO metadata, sitemap, private `noindex` | `Must` | **Implemented (Code)** | Verified in Next.js build |
| `FR-069` | Online customer payments & refunds | `Later` | **Later Phase (Not Implemented)** | Direct-pay pilot (`PAY_AT_PROVIDER`) |
