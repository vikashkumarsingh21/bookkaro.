# BOOKKARO Local Setup (Milestone 2)

## Prerequisites
- Node.js `>= 22.0.0` and npm `>= 10.0.0`
- PostgreSQL 16+ with `postgis` and `btree_gist` extensions (or a Supabase project)

## Setup Steps
1. Copy `.env.example` to `.env` (and `apps/web/.env.local` if needed) and populate PostgreSQL + Supabase Auth/Storage values. Never commit `.env` or expose `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_JWT_SECRET` in `NEXT_PUBLIC_*` variables.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Apply ordered SQL migrations `database/migrations/0001_extensions_and_schemas.sql` through `0007_rls_and_storage_policies.sql` to your PostgreSQL/Supabase database.
4. Build, typecheck, lint, and run tests:
   ```bash
   npm run build
   npm run typecheck
   npm run lint
   npm run test:smoke
   ```
5. Start the API and Web servers:
   ```bash
   npm run dev:api   # http://localhost:4000/v1/health
   npm run dev:web   # http://localhost:3000
   ```
