# BOOKKARO Architecture (Milestone 2)

Modular monolith (`npm` workspaces) with one authoritative NestJS `/v1` API (`apps/api`), one worker (`apps/worker`), one Next.js App Router frontend (`apps/web`), and PostgreSQL + PostGIS + Supabase Auth/Storage.

- **Single write authority**: Browser clients never write directly to `bookkaro.*` tables; all mutations go through `/v1` in `apps/api` with `SupabaseAuthGuard`, CSRF Origin checks, and `evaluateAuthorization`.
- **Database defense-in-depth**: `bookkaro` schema revokes `PUBLIC` access, enables RLS on all tables, enforces `(id, provider_id)` composite FKs, and exposes only approved public fields via `bookkaro_public.published_branches`.
- **Detailed references**: [DATABASE.md](DATABASE.md), [AUTH_AND_PERMISSIONS.md](AUTH_AND_PERMISSIONS.md), [STORAGE_SECURITY.md](STORAGE_SECURITY.md), [LOCAL_SETUP.md](LOCAL_SETUP.md).
