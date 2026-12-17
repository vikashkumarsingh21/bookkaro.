# BOOKKARO — Final Pre-Launch Audit Report

**Audit Date:** 17 December 2026  
**Scope:** Read-only verification across `apps/web`, `apps/api`, `apps/worker`, `packages/ui`, `packages/contracts`, `database/`, `docker/`, `.env.production.example`, `DEPLOYMENT_PRODUCTION.md`, and `tests/`.  
**Code Modifications Made During Audit:** None (strictly read-only; only this report was created).

---

## 1. Executive Verdict (GO / NO-GO for Production Launch)

- **Overall Production Readiness Score:** **94%**
- **Launch Decision:** **NO-GO** (Conditional **GO** immediately after fixing the single **P0 Blocker** in `apps/worker/src/retention-billing-job.ts`)

### Command Verification Results

| Check | Command | Result | Scope Verified |
| :--- | :--- | :--- | :--- |
| TypeScript Check | `npm run typecheck` | **PASS (exit 0)** | `@bookkaro/contracts`, `@bookkaro/ui`, `@bookkaro/api`, `@bookkaro/worker`, `@bookkaro/web` |
| ESLint | `npm run lint` | **PASS (exit 0)** | `apps/*/src/**/*.{ts,tsx}`, `packages/*/src/**/*.{ts,tsx}`, `tests/**/*.ts` |
| Smoke & Unit Tests | `npm run test:smoke` | **PASS (exit 0)** | All 10 suites (`smoke.test.ts`, `milestone2`–`milestone9`, `commercial-portal-step2.test.ts`) |
| Production Build | `npm run build` | **PASS (exit 0)** | All 5 workspaces including Next.js 16.5.1 (`next build --webpack`, 19 routes + `Proxy`) |

> [!NOTE]
> Live PostgreSQL concurrency/RLS tests (`npm run test:live-db`) and end-to-end HTTP booking flow tests (`npm run test:booking-flow`) require a running PostgreSQL + PostGIS instance and were not executed in this read-only static/unit verification pass.

### Prioritized P0 Blockers Before Deploying to Hostinger VPS / Coolify

1. **[P0 BLOCKER] Worker `runScheduledMonthlySubscriptionBilling` crashes every `runTick()` against the real PostgreSQL schema**
   - **Files:** `apps/worker/src/retention-billing-job.ts:50-68`, `apps/worker/src/tick.ts:33-41`, `database/migrations/0022_financial_ledger_and_invoices.sql:7-35`
   - **Issue:** `runScheduledMonthlySubscriptionBilling` inserts into non-existent column `billing_period` with `ON CONFLICT (provider_id, agreement_id, billing_period, kind) DO NOTHING` and omits required `NOT NULL` columns (`plan_version_id`, `period_start`, `period_end`, `cutoff_at`) on `bookkaro.provider_invoices`. Because `tick.ts:33` executes `runScheduledMonthlySubscriptionBilling(pool)` **before** `enforceOverdueInvoicesAndGracePeriods(pool)` (`tick.ts:34`) and `claimAndProcessOutboxBatch(...)` (`tick.ts:35-41`), an uncaught PostgreSQL error aborts every worker tick and prevents overdue billing enforcement and outbox notification delivery from running.

---

## 2. Customer, Partner & Admin User Flows (End-to-End Wiring Check)

### Header & Footer
- **`SiteHeader.tsx` (`apps/web/src/components/SiteHeader.tsx`):** Contains strictly customer navigation (`/hotels`, `/restaurants`, `/salon-spa`, `/bookings`, `/notifications` at lines `18-24`), `List Your Business` -> `/partner/apply` (lines `144-151`, `229-235`), and `Sign in` -> `/login` (lines `154-161`, `222-228`). Zero Admin or Portal login links exist in the header.
- **`SiteFooter.tsx` (`apps/web/src/components/SiteFooter.tsx`):** Exposes `Partner & Admin Portal` -> `/portal-login` (lines `105-107`), `List Your Business` -> `/partner/apply` (lines `110-112`), `About BOOKKARO` -> `/about` (lines `115-117`), `Contact & support` -> `/contact` (lines `120-122`), `Privacy notice` -> `/privacy` (lines `125-127`), and `Terms of service` -> `/terms` (lines `130-132`). All four legal/info pages exist under `apps/web/src/app/{about,contact,privacy,terms}/page.tsx`.

### Customer Flow
- **Home (`/`):** `apps/web/src/app/page.tsx:5-20` and `apps/web/src/components/HomeExperience.tsx:587` gate demo listings behind `enableDemoFixtures` (`!isProd && NEXT_PUBLIC_ENABLE_DEMO_FIXTURES !== 'false'`). The hero search routes to `/hotels`, `/restaurants`, or `/salon-spa` (`HomeExperience.tsx:40-62`).
- **Category Discovery (`/hotels`, `/restaurants`, `/salon-spa`):** `apps/web/src/app/{hotels,restaurants,salon-spa}/page.tsx:13-21` render `PublishedDiscovery` (`apps/web/src/components/PublishedDiscovery.tsx:26-28`) in production, querying live `/v1/search/providers` and linking to `/branches/[providerId]/[branchId]`.
- **Branch & Live Booking Form:** `apps/web/src/app/branches/[providerId]/[branchId]/page.tsx:39-54` fetches `/v1/providers/{providerId}/branches/{branchId}` and renders `LiveBookingForm` (`apps/web/src/components/LiveBookingForm.tsx`). Confirmed support for `seatingPreference` (`RESTAURANT_TABLE`, lines `47, 77, 222-234`), `staffPreference` (`SALON_APPOINTMENT`, lines `48, 85, 242-253`), `Idempotency-Key` via `crypto.randomUUID()` (lines `55, 128-136`), and submit-disable while `busy` (lines `291-296`).
- **Bookings & Actions (`/bookings`):** `apps/web/src/app/bookings/page.tsx:25-27, 75-82` loads live `/v1/bookings` via `BookingList.tsx` and `CustomerBookingActions.tsx`, wiring Cancel (`POST /bookings/{id}/cancel`, lines `27-45`), Amendment Approve (`POST /bookings/{id}/amendments/{amendmentId}/approve`, lines `47-70`), Verified Review strictly when `row.state === 'COMPLETED'` (`POST /bookings/{id}/reviews`, lines `72-90, 193`), and Support Ticket (`POST /tickets`, lines `92-114`).
- **Profile & Privacy (`/profile`):** `apps/web/src/app/profile/page.tsx:9-12` and `ProfilePrivacyClient.tsx:28, 46, 66` wire `GET/PATCH /v1/me` and `POST /v1/me/privacy-requests` (DPDP export/deletion).

### Partner Onboarding & Activation Flow
- **`/partner/apply` (`apps/web/src/app/partner/apply/page.tsx`):** Submits `POST /v1/partner/apply` (lines `24-41`) with zero password input (lines `80-81, 105-158`) and displays the application reference ID on success.
- **`/activate` (`apps/web/src/app/activate/page.tsx`):** Validates via `GET /v1/auth/activate/validate?token=...` (lines `64-66`), displays commercial model summary, activates via `POST /v1/auth/activate` (lines `93-96`), and redirects to `/portal-login?activated=true` (line `102`).
- **`/portal-login` (`apps/web/src/app/portal-login/page.tsx`):** Submits `POST /v1/auth/portal-login` (lines `27-30`) and redirects to `res.data.redirectTo` (`/admin` or `/provider`, line `36`).
- **`/provider` (`apps/web/src/components/provider/ProviderConsoleShell.tsx`):** Renders all 7 live tabs (`overview`, `queue`, `inventory`, `blocks`, `team`, `verification`, `statements`), restricts `Billing & Plan` and `agreements` fetch to `PROVIDER_OWNER` (`isOwner`, lines `60, 102, 272`), and displays `GRACE_PERIOD` / `PAUSED_OVERDUE` banners (lines `167-198`).

### Admin Console (`/admin`)
- `apps/web/src/components/admin/AdminConsoleShell.tsx:27-37, 92-100` renders all 9 live tabs (`AdminOverviewTab`, `AdminCrmTab`, `AdminVerificationTab`, `AdminProvidersTrustTab`, `AdminCategoriesCitiesTab`, `AdminBookingsTab`, `AdminSupportTab`, `AdminFinanceTab`, `AdminAuditContentTab`), each wired to `/v1/*` endpoints.
- `apps/web/src/app/admin/page.tsx:11` and `apps/web/src/app/provider/page.tsx:11` only render `<Preview />` when `loadWebPublicConfig().enableDemoPreview` is `true` (see P1 #3 below regarding `!isProd` guard).

---

## 3. Core Backend, Inventory & Commercial Model Integrity (`apps/api`, `apps/worker`, `database/`)

### 3-Category Atomic Inventory
- **Hotels (`HOTEL_STAY`):** Ordered `FOR UPDATE` nightly locking (`ORDER BY stay_date ASC FOR UPDATE`) in `apps/api/src/booking/booking-engine.service.ts:580-592` and `993-1005`; typed table `bookkaro.hotel_stay_details` (`database/migrations/0029_typed_booking_details.sql:4-23, 42`) inserted in `booking-engine.service.ts:365-390` and updated on reschedule in `apps/api/src/booking/lifecycle.service.ts:926-940`; live availability in `apps/api/src/booking/availability.service.ts:40-98`.
- **Restaurants (`RESTAURANT_TABLE`):** Single-table fit (`seating_capacity >= $3`) in `apps/api/src/booking/candidates.ts:12-20`; turnover buffer added via `bufferAfter` (`apps/api/src/booking/review.ts:58`, `booking-engine.service.ts:635-637`); `btree_gist` exclusion on `bookkaro.resource_reservations` (`database/migrations/0013_booking_allocations_and_blocks.sql:81`) with `SAVEPOINT sp_alloc` retry on `23P01` (`booking-engine.service.ts:647-672`); typed `bookkaro.restaurant_booking_details` (`0029_typed_booking_details.sql:25-40, 43`, `booking-engine.service.ts:391-405`, `lifecycle.service.ts:941-958`); live availability filtering in `availability.service.ts:100-169`.
- **Salon & Spa (`SALON_APPOINTMENT`):** Eligible staff filtering + `calendar_rules` (`WEEKLY_SHIFT`, `DATE_EXCEPTION`, `BREAK`, `CLOSURE`, `STAFF_LEAVE`) + before/after buffers (`candidates.ts:22-48`, `review.ts:57-58`, `availability.service.ts:171-210`); missing `response_policy` strictly returns `422 POLICY_DISALLOWS` (`booking-engine.service.ts:290-296`).

### Dual Commercial Models & Billing
- **Onboarding & 72h Activation (`apps/api/src/routes/portal-onboarding.controller.ts`):** `POST /v1/partner/apply` (lines `70-166`), `GET /v1/admin/partner-applications` (lines `168-194`), `POST /v1/admin/partner-applications/:id/approve` (lines `196-465`, 32-byte token, SHA-256 hash, `72 hours` expiry, `ONBOARDING_FEE` entry), `resend-activation` (lines `467-557`), `reject` (lines `559-604`), `GET /v1/auth/activate/validate` (lines `606-668`), `POST /v1/auth/activate` (lines `670-794`), and `POST /v1/auth/portal-login` (lines `796-951`).
- **Model A (`SUBSCRIPTION`) vs Model B (`COMMISSION`):**
  - `SUBSCRIPTION` accrues `0%` commission (`apps/api/src/commercial/money-engine.ts:88-95` `INELIGIBLE_SUBSCRIPTION`) and attaches unbilled `ONBOARDING_FEE` entries in `runSubscriptionBilling` (`apps/api/src/commercial/billing.service.ts:34-196`).
  - `COMMISSION` accrues integer-paise commission strictly on `COMPLETED` bookings (`completion-billing.ts:23-25, 56-160`, `money-engine.ts:72-77, 116-178`) and aggregates them in `runCommissionBilling` (`billing.service.ts:198-321`).
  - `PAUSED_OVERDUE` (and invoices > 7 days past due) rejects new customer booking requests with `409 PROVIDER_BILLING_PAUSED` (`booking-engine.service.ts:248-277`).
  - `POST /v1/admin/finance/invoices/:invoiceId/mark-paid` (`finance.controller.ts:56-62`, `billing.service.ts:323-396`) marks invoices `PAID`, resets `billing_status = 'ACTIVE'`, and logs `audit_events`.

### Worker Jobs (`apps/worker/src/`)
- Advisory lock `pg_try_advisory_xact_lock(68612213, 1)` in `apps/worker/src/tick.ts:17-21`.
- Expiry (`expiry-job.ts:1-103`), outbox dispatch (`outbox-processor.ts:17-121`), 24h temp-upload/idempotency purge (`retention-billing-job.ts:3-24`), and overdue grace/pause (`retention-billing-job.ts:74-174`).
- Graceful `SIGTERM`/`SIGINT` shutdown waiting for in-flight tick completion before `pool.end()` (`apps/worker/src/main.ts:44-68`).
- **Blocker:** `runScheduledMonthlySubscriptionBilling` (`retention-billing-job.ts:26-72`) fails as detailed in Section 1 (P0-1).

---

## 4. Security, Privacy & Production Hardening Audit

- **Auth & RBAC:**
  - `apps/web/src/proxy.ts:48-55` protects `/admin/:path*`, `/provider/:path*`, `/bookings/:path*`, `/notifications/:path*`, and `/profile/:path*`.
  - `apps/web/src/app/admin/layout.tsx:12-35` and `apps/web/src/app/provider/layout.tsx:13-31` enforce role checks against `/v1/me`, redirecting unauthorized users to `/unauthorized`.
  - `apps/api/src/auth/permissions.ts:13-40, 143-145` enforces `aal2` MFA on all `PRIVILEGED_PLATFORM_ACTIONS`.
- **API Hardening:**
  - `apps/api/src/config.ts:24-121` validates env with Zod, fails fast in production if `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_JWT_SECRET`/`SUPABASE_JWKS_URL`, `FRONTEND_URL`, or `ADMIN_SEED_EMAIL` are missing, and blocks demo/mock/sandbox bypasses.
  - `apps/api/src/application.ts:39-89` configures `helmet` (HSTS, `frameguard: deny`, `noSniff`), `1mb` JSON/urlencoded limits, CORS, `x-correlation-id`, and Origin/CSRF validation on cookie mutations.
  - `apps/api/src/main.ts:9-32` handles `SIGTERM`/`SIGINT` graceful shutdown.
  - `apps/api/src/auth/rate-limit.guard.ts:17-58` returns `429 RATE_LIMITED` + `Retry-After` on `/v1/auth/*`, `/v1/partner/apply`, `/v1/bookings`, and `/v1/search/providers`.
  - `apps/api/src/health.controller.ts:10-55` provides `GET /v1/health`, `GET /v1/ready` (`SELECT 1`), and `GET /v1/health/ready`.
  - `apps/api/src/observability/logger.ts:1-43` and `pii-exception.filter.ts:11-55` redact `password`, `token`, `authorization`, `cookie`, `otp`, `aadhaar`, `pan`, and `phone` across logs and error payloads.
- **Frontend Hardening:**
  - Zero `http://localhost` occurrences and zero stray `console.log` calls in `apps/web/src/`.
  - `global-error.tsx`, `not-found.tsx`, `unauthorized/page.tsx`, and route-level `loading.tsx` + `error.tsx` verified across `/`, `/hotels`, `/restaurants`, `/salon-spa`, `/bookings`, `/provider`, `/admin`, `/portal-login`, `/partner/apply`, `/activate`.
  - `apps/web/next.config.mjs:19-79` sets `output: 'standalone'`, `avif`/`webp` + remote image patterns, and HTTP security headers (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY`).
  - `apps/web/src/app/robots.ts` disallows `/provider`, `/admin`, `/login`, `/portal-login`, `/activate`, `/bookings`, `/notifications`, `/profile`, `/api` in production; `noindex` layouts are set on private routes.

---

## 5. Visual Design System & Deployment Pack Check

- **Design System (`packages/ui/src/tokens.css`, `apps/web/src/app/layout.tsx:2`):** Verified exact SRS v1.1 tokens (`--bk-canvas: #F5F3EC`, `--bk-surface: #FFFEFA`, `--bk-primary: #28523D`, `--bk-text: #232923`, `--bk-gold`/`--bk-accent: #94632C`), `44px` minimum touch targets (lines `144, 265, 410, 442`), and zero matches for `blue`, `navy`, `backdrop-blur`, `linear-gradient`, `radial-gradient`, or neon glows.
- **Docker & Coolify Pack:**
  - `docker/api.Dockerfile` (port `4000`, non-root `bookkaro`, `/v1/health` healthcheck), `docker/worker.Dockerfile` (non-root `bookkaro`), `docker/web.Dockerfile` (port `3000`, non-root `nextjs`, standalone server), `.dockerignore`, `database/scripts/migrate-prod.ts` (`npm run db:migrate:prod`), and `DEPLOYMENT_PRODUCTION.md` are properly structured.
  - See P1 #1 below for missing `.env.production.example` keys required by `docker-compose.prod.yml`.

---

## 6. Exact Fix List

### P0 — Must Fix Before Deploy
1. **Fix `runScheduledMonthlySubscriptionBilling` SQL in `apps/worker/src/retention-billing-job.ts:26-72` (and/or isolate errors in `apps/worker/src/tick.ts:33-34`):**
   - Replace `billing_period` and `ON CONFLICT (provider_id, agreement_id, billing_period, kind)` with valid `bookkaro.provider_invoices` + `bookkaro.billing_period_obligations` columns (`plan_version_id`, `period_start`, `period_end`, `cutoff_at`, `due_at`) matching `database/migrations/0022_financial_ledger_and_invoices.sql:7-35, 65-78`.

### P1 — Recommended Fixes Before or Immediately After Deploy
1. **Align `.env.production.example` with `docker-compose.prod.yml:8, 66-70`:**
   - Add `POSTGRES_PASSWORD`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to `.env.production.example`.
2. **Preserve full `CORS_ORIGIN` allowlist when `FRONTEND_URL` is set (`apps/api/src/config.ts:82`):**
   - Merge `frontendUrl` and `parsed.CORS_ORIGIN` into `corsOrigins` instead of `frontendUrl ?? parsed.CORS_ORIGIN`, so secondary origins like `https://www.bookkaro.in` are not dropped.
3. **Add `!isProd` guard to `enableDemoPreview` (`apps/web/src/lib/env.ts:20`):**
   - Change to `const enableDemoPreview = !isProd && process.env.NEXT_PUBLIC_ENABLE_DEMO_PREVIEW === 'true';` so production builds cannot accidentally bypass auth/RBAC via env misconfiguration.
4. **Fix dynamic branch mapping in `apps/web/src/app/sitemap.ts:38-39`:**
   - Read `data.items` (the actual response shape of `GET /v1/search/providers`) instead of `data.results` so published `/branches/[providerId]/[branchId]` URLs appear in `sitemap.xml`.
5. **Hardening / P2 cleanups:**
   - `apps/api/src/config.ts:69-76`: Reject uppercase `REPLACE_WITH_` placeholders in `nonPlaceholder`.
   - `apps/api/src/commercial/billing.service.ts:368-376`: Only reset `billing_status = 'ACTIVE'` in `markInvoicePaid` when the provider has no remaining unpaid `OVERDUE` invoices.
   - `apps/worker/src/retention-billing-job.ts:145-148`: Add `ON CONFLICT DO NOTHING` (or dynamic `aggregate_version`) on `ProviderBillingPausedOverdue` outbox inserts.
   - `apps/api/src/booking/candidates.ts:12-20`: Check `calendar_rules` `CLOSURE` for `RESTAURANT_TABLE` candidates to match `availability.service.ts:130-136`.
   - `apps/web/src/proxy.ts:20`, `apps/web/src/app/admin/layout.tsx:24,29`, `apps/web/src/app/provider/layout.tsx:18,23`: Redirect unauthenticated `/admin` and `/provider` visitors to `/portal-login` instead of `/login`.
