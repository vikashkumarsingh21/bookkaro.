# BOOKKARO Milestone 9 — Complete Repository & QA Audit

**Audit Date**: 2026-12-12  
**Auditor Role**: Principal Software Engineer, QA Architect & Security Engineer  
**Environment**: Local Windows workspace (Node `v22.17.1`, npm `11.19.0`; **no** `psql`, `docker`, `supabase` CLI, `.env`, or live SMS/email vendor keys).

## 1. Defects Discovered & Fixed

| ID | Severity | Description | Location | Status |
| :--- | :--- | :--- | :--- | :--- |
| `P1-01` | **P1 HIGH** | Duplicate `@Controller('v1')` prefix collided with `app.setGlobalPrefix('v1')` in `main.ts`, mounting routes at `/v1/v1/...` instead of `/v1/...`. | `commercial.controller.ts`, `finance.controller.ts`, `ops-crm.controller.ts`, `analytics-privacy.controller.ts` | **FIXED** (changed to `@Controller()`, locked by `milestone9-qa-security.test.ts`) |
| `P1-02` | **P1 HIGH** | Same 4 controllers read `req.user` instead of `req.principal!` (set by `SupabaseAuthGuard`), which would throw `TypeError` at runtime on authenticated requests. | `commercial.controller.ts`, `finance.controller.ts`, `ops-crm.controller.ts`, `analytics-privacy.controller.ts` | **FIXED** (switched to `RequestWithPrincipal` / `req.principal!`, locked by `milestone9-qa-security.test.ts`) |
| `P2-01` | **P2 MEDIUM** | `/bookings` private customer route lacked an explicit `noindex` `layout.tsx` metadata boundary (unlike `/admin`, `/provider`, `/notifications`). | `apps/web/src/app/bookings/layout.tsx` | **FIXED** (`robots: { index: false, follow: false }`, locked by `milestone9-qa-security.test.ts`) |
| `P1-03` | **P1 HIGH (ENV BLOCKED)** | Live PostgreSQL + PostGIS, Supabase Auth, and external SMS/email vendor credentials are absent locally; live DB E2E, RLS, and multi-connection concurrency suites cannot execute in this workspace. | Local environment (`.env` absent; no `psql`/`docker`/`supabase`) | **OPEN BLOCKER** (see `RELEASE_BLOCKERS.md`) |

## 2. Architecture & Requirement Classification

- **SRS Baseline Note**: Attached `BOOKKARO_SRS_v1_0.pdf` and `docs/requirements.csv` contain **79 FRs** (70 MVP: 64 Must, 6 Should; 9 Later) and **24 NFRs** (23 Must, 1 Should).
- **VERIFIED (Local Build/Unit/Contract/Static)**: Design system tokens (`#28523D`, `#F5F3EC`, `#FFFEFA`, `#232923`), Next.js 13/13 route builds, strict TypeScript across all 5 workspaces, ESLint, pure money/rate BigInt math, deadline calculation, template escaping/localization fallback, HTML sanitization, CSV formula-injection protection, RBAC/MFA decision matrix, and SQL migration presence (`0001`–`0025`).
- **IMPLEMENTED BUT NOT VERIFIED (Live DB Required)**: `FR-001`–`FR-068`, `FR-079` end-to-end PostgreSQL execution, RLS policy enforcement, and multi-connection concurrency.
- **PARTIALLY IMPLEMENTED**: `FR-078` (EN/HI template & UI fallback implemented; human translation review pending).
- **LATER PHASE**: `FR-069` (online customer payment gateways & refunds) and deferred categories (`VEHICLE_CARE`, etc.).
