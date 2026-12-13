# Three-Category Concurrency Results (Milestone 13)

- **Environment**: Local Windows workspace (`DATABASE_URL` / `MIGRATION_DATABASE_URL` absent).
- **Date**: 2026-12-13
- **Test Harness (`npm run test:live-db`)**: [live-db-concurrency-rls.test.ts](file:///c:/Users/vk010/Downloads/book%20karo%20deatils/codebase/tests/live-db-concurrency-rls.test.ts) uses `runWithBarrier(100, ...)` across `max: 105` `pg` `Pool` connections so all `100` connections contend simultaneously at the database-constraint level:
  - **Hotels**: 1 remaining room across `[2026-12-20, 2026-12-23)` (3 nights) -> asserts exactly `1` winner.
  - **Restaurants**: 1 fitting table `[19:00, 20:45)` (`btree_gist` exclusion) -> asserts exactly `1` winner.
  - **Salon & Spa**: 1 eligible staff `[10:00, 11:00)` (`btree_gist` exclusion) -> asserts exactly `1` winner.
- **Honest Scope Note**: `live-db-concurrency-rls.test.ts` exercises **database-constraint contention** directly; full end-to-end NestJS `BookingEngineService` HTTP contention tests remain to be run once a live DB + Supabase Auth environment is connected.
- **Execution Status (`NFR-007`)**: **`BLOCKED_BY_CONFIG`** (exits code `2` locally; `NFR-007` remains `BLOCKED` in `SRS_COMPLIANCE_MATRIX.csv`).
