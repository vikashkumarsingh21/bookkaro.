# Database Setup & Migration Results (Milestone 13)

- **Environment**: Windows local workspace (Node `v22.17.1`, npm `11.19.0`, `pg 8.13.1`, `@supabase/supabase-js 2.49.1`, `@supabase/ssr 0.5.2`, `jose 5.9.6`; **no** `psql`, `docker`, `supabase` CLI, or `.env`).
- **Date**: 2026-12-13
- **Connection Separation**: `.env.example` and [migrate.ts](file:///c:/Users/vk010/Downloads/book%20karo%20deatils/codebase/database/scripts/migrate.ts) separate `MIGRATION_DATABASE_URL` (direct session-mode port `5432` for DDL and `SET LOCAL ROLE` tests) from `DATABASE_URL` (runtime/pooled connection).
- **Execution Status (`npm run db:migrate`, `0001`–`0025`)**: **`BLOCKED_BY_CONFIG`** (exits with code `2` when `MIGRATION_DATABASE_URL` / `DATABASE_URL` is unset).
- **Windows Setup Procedure**:
  1. Option A (Local): Run `winget install PostgreSQL.PostgreSQL.16` in an elevated PowerShell prompt, install PostGIS via Stack Builder, create database `bookkaro_dev`, and run `CREATE EXTENSION postgis; CREATE EXTENSION btree_gist;`.
  2. Option B (Cloud Staging): Create a non-production Supabase project (with PostGIS enabled) and set `MIGRATION_DATABASE_URL` (direct connection) and `DATABASE_URL` in `.env`.
  3. Run `npm run db:migrate`.
