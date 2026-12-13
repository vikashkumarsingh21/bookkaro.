# RLS & Tenant Security Results (Milestone 12)

- **Environment**: Local Windows workspace (`psql`/`DATABASE_URL` absent).
- **Date**: 2026-12-12
- **Test Harness Built**: [live-db-concurrency-rls.test.ts](file:///c:/Users/vk010/Downloads/book%20karo%20deatils/codebase/tests/live-db-concurrency-rls.test.ts) (`npm run test:live-db`) exercises `SET LOCAL ROLE authenticated` + `request.jwt.claim.sub` across isolated `Customer A`, `Customer B`, `Provider A`, and `Provider B`.
- **Execution Status**:
  - Application-layer RBAC & controller guard checks (`milestone2`, `milestone9`): **PASS**
  - Live PostgreSQL RLS role-switching execution (`NFR-011`): **`BLOCKED_BY_CONFIG`** (exits code `2` without `DATABASE_URL`).
