# BOOKKARO Release Blockers (Milestone 13 Assessment)

This milestone assessment predates the December 13 database and HTTP verification. See the [current release review](PRODUCTION_REVIEW.md) for results and outstanding work.

1. **No Live PostgreSQL + PostGIS Instance (`P0` Verification Blocker)**:
   - Local environment lacks `psql`, `docker`, `supabase` CLI, and `.env` (`MIGRATION_DATABASE_URL` / `DATABASE_URL`).
   - Blocks `npm run db:migrate` (`0001`–`0025`), `npm run test:live-db` (`NFR-007` 100-connection barrier concurrency), and `NFR-011` (live RLS).
2. **No Live Supabase Auth & Private Storage Credentials (`P1` External Blocker)**:
   - Blocks live phone OTP SMS (`FR-001`), live MFA/revocation (`NFR-010`), and 5-minute signed private Storage URLs (`NFR-012`).
   - Note: `jwt-verifier.ts` supports asymmetric JWKS verification via `SUPABASE_URL` without requiring a legacy `SUPABASE_JWT_SECRET`.
3. **External Notification, Geocoding & Tax/Issuer Configuration (`P1` Config/Governance Blocker)**:
   - Live SMS/email (`FR-042`–`FR-044`), geocoding (`FR-015`), and `billing_issuer_configs` (`FR-064`, `FR-066`) remain unconfigured/unapproved.
4. **Staging W1 Load, PITR Restore & Alerting (`P1` Ops Blocker)**:
   - `NFR-001`–`NFR-006`, `NFR-008`, `NFR-022`–`NFR-024` require staging infrastructure.
