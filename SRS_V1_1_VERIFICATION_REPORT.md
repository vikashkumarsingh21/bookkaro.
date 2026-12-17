# BOOKKARO SRS v1.1 Verification & QA Audit Report

**Audit Date:** 2026-12-17  
**Specification Baseline:** `BOOKKARO_SRS_v1_1_Three_Categories.pdf` (Version 1.1 — 12 December 2026; Patna launch for Hotels, Restaurants, and Salon & Spa; 80 FRs, 24 NFRs, 10 UCs, 26 UATs)  
**Audit Mode:** Strict, evidence-based, READ-ONLY inspection of `apps/`, `packages/`, `database/`, and `tests/`. Zero application, schema, or config files were modified.

---

## 1. Executive Summary & Readiness Scorecard

### Overall MVP Readiness Scorecard

| Audit Dimension | Score / Status | Breakdown & Rationale |
| :--- | :--- | :--- |
| **66 MVP `Must` FRs** | **27 DONE / 39 PARTIAL / 0 MISSING** (**40.9% DONE**, **100% started**) | Core backend transactional engines, 28 SQL migrations, and public customer discovery exist, but 39 Must FRs are `PARTIAL` due to missing live Provider/Admin UIs, missing typed detail tables (`hotel_stay_details`, `restaurant_booking_details`), unconfigured external SMS/OTP/geocoding/tax adapters, missing `PATCH /branches/:branchId`, `422`/`429` HTTP semantics, and `aal2` MFA gaps. |
| **6 MVP `Should` FRs** | **0 DONE / 5 PARTIAL / 1 MISSING** (**0% DONE**) | `FR-022` (saved providers), `FR-045` (localized templates), `FR-047` (review moderation), `FR-057` (editorial content), and `FR-068` (CSV exports) have backend routes/SQL but lack live UI wiring or full delivery; `FR-078` (English/Hindi UI switcher) is `MISSING` in `apps/web`. |
| **8 Later / Phase 2–3 FRs** | **8 LATER (Not counted as MVP failures)** | `FR-069`, `FR-072`–`FR-077`, `FR-080` are correctly excluded from MVP launch booking flows. |
| **3 Category Inventory Engines** | **78% Ready (Backend Strong / Schema & Advisory Gaps)** | Atomic hotel nightly row-locking (`ORDER BY stay_date FOR UPDATE`), restaurant single-table fit + turnover + `btree_gist` exclusion, and salon staff eligibility + buffers + `calendar_rules` are implemented in `apps/api/src/booking/`. Gaps: missing `hotel_stay_details` & `restaurant_booking_details` tables, static advisory `availability.service.ts` for restaurant/salon, and live DB concurrency suite not executed in this environment. |
| **Security & RBAC** | **72% Ready** | JWT verification (`HS256`/JWKS), `revoked_before` session invalidation, branch-scoped `BRANCH_MANAGER`, `SERVICE_STAFF` restrictions, private KYC magic-byte validation, and `aal2` MFA checks exist. Gaps: `DOCUMENT_DOWNLOAD`, `PUBLICATION_MANAGE`, and `INVOICE_READ` lack `aal2` MFA; `appealReview` omits `branchId`; `assertStaffEntitlementAvailable` is unused; no `429` rate limiting. |
| **UI / Design System** | **62% Ready** | Zero blue/navy accents, zero glassmorphism/gradients/neon, honest `REQUESTED` vs `CONFIRMED` status UX, 3 distinct category request forms in demo mode, and mobile persistent destination header. Gaps: `tokens.css` hexes deviate slightly from SRS (`#F8F4EC` vs `#F5F3EC`, `#174D3B` vs `#28523D`), live Provider/Admin workspaces lack inventory/verification/billing/support/audit UIs, Customer `LiveBookingForm` omits `seatingPreference`/`staffPreference`, and Footer/Help/Profile/Saved/Hindi routes are missing. |
| **Automated Test Coverage** | **45% Ready (Unit Strong / Live DB & E2E Unexecuted Locally)** | 9 unit/static suites pass (`npm run test:smoke`), but `tests/live-db-concurrency-rls.test.ts` and `tests/live-booking-flow.test.mjs` require live PostgreSQL (`DATABASE_URL`/`TEST_DATABASE_URL` absent) and were not run. 0 automated tests exist for `NFR-001`–`NFR-006`, `NFR-013`–`NFR-018`, `NFR-022`, `NFR-024`, or `UAT-01`, `UAT-02`, `UAT-06`, `UAT-07`, `UAT-16`, `UAT-18`. |

### Build & Static Check Results (Observed in This Session)

> **Note on Prisma:** This repository does **not** use Prisma (`prisma/schema.prisma` does not exist). It uses raw PostgreSQL + PostGIS SQL migrations in `database/migrations/0001_*.sql` through `0028_*.sql` with `pg` and `database/scripts/migrate.ts`. Therefore `npx prisma validate` is N/A.

| Command | Exit Code | Observed Output Summary |
| :--- | :--- | :--- |
| `npm run typecheck` (`tsc -p tsconfig.json --noEmit` across `@bookkaro/contracts`, `@bookkaro/ui`, `@bookkaro/api`, `@bookkaro/worker`, `@bookkaro/web`) | `0` (`PASS`) | All 5 workspaces passed strict TypeScript checking with 0 errors. |
| `npm run lint` (`eslint "apps/*/src/**/*.{ts,tsx}" "packages/*/src/**/*.{ts,tsx}" "tests/**/*.ts"`) | `0` (`PASS`) | ESLint 9 passed with 0 errors/warnings across `apps/`, `packages/`, and `tests/`. |
| `npm run test:smoke` (9 suites: `smoke.test.ts`, `milestone2-security.test.ts` .. `milestone9-qa-security.test.ts`) | `0` (`PASS`) | All 9 unit/static suites passed. (Note: these run in-memory/regex checks with no live PostgreSQL or HTTP server.) |
| `npm run test:live-db` (`tests/live-db-concurrency-rls.test.ts`) | `NOT RUN` | Blocked locally: no `.env` or live PostgreSQL + PostGIS instance (`DATABASE_URL` / `MIGRATION_DATABASE_URL` unset). |
| `npm run test:booking-flow` (`tests/live-booking-flow.test.mjs`) | `NOT RUN` | Blocked locally: requires `TEST_DATABASE_URL` and built Next.js server. |

### Top 10 Critical Blockers Stopping Pilot Launch Right Now

1. **No Live PostgreSQL + PostGIS Execution (`test:live-db` & `test:booking-flow` unverified):** No `.env`, `DATABASE_URL`, or `TEST_DATABASE_URL` is configured locally; migrations `0001`–`0028`, `btree_gist` exclusion, and 100-concurrent acceptance races have not been verified in this environment.
2. **External Notification Delivery Unconfigured (`FR-042`–`FR-044`):** `apps/api/src/notifications/channel-adapter.ts` only has `UnconfiguredChannelAdapter` (`BLOCKED_BY_CONFIG`) and `LocalSandboxTransport`; `apps/worker/src/tick.ts` only delivers `BOOKING_INBOX` (in-app) and does not dispatch `notification_deliveries` to live SMS/email/WhatsApp providers.
3. **Live Supabase Auth OTP & Private Storage Credentials Missing (`FR-001`, `FR-011`, `NFR-012`):** Phone OTP SMS delivery and 5-minute signed private KYC Storage URLs require live Supabase Auth/SMS and Storage bucket configuration.
4. **Live Provider Portal & Admin Console UIs Incomplete (`FR-005`, `FR-009`, `FR-010`, `FR-051`–`FR-065`):** `apps/web/src/components/LiveWorkspace.tsx` only wires provider registration, booking accept/decline, analytics summary, and CSV export download. Category inventory management (hotel stock, restaurant tables/sessions, salon staff/calendars), manual blocks, verification review, CRM leads, support tickets, billing/invoices, and audit logs exist only as static demo previews (`Preview.tsx`) or API endpoints without live UI.
5. **Admin MFA (`aal2`) & RBAC Gaps (`FR-004`, `FR-011`, `FR-047`):** `DOCUMENT_DOWNLOAD`, `PUBLICATION_MANAGE`, and `INVOICE_READ` are omitted from `PRIVILEGED_PLATFORM_ACTIONS` in `apps/api/src/auth/permissions.ts:13-37` (allowing `aal1` admin access). `appealReview` (`reviews.controller.ts:315`) omits `branchId`, blocking `BRANCH_MANAGER` appeals. `assertStaffEntitlementAvailable` is never called on invitation creation.
6. **Missing API Error Semantics (`422` & `429`) & Missing `PATCH /branches/:branchId` (`FR-008`, SRS §11.2–11.3):** Zero `422` (`UnprocessableEntityException`) or `429` (`TooManyRequestsException`/rate limiter) implementations exist in `apps/api/src/`. `PATCH /v1/providers/:providerId/branches/:branchId` is unimplemented despite `BRANCH_UPDATE` existing in `permissions.ts`.
7. **Missing Typed Category Detail Tables (`hotel_stay_details`, `restaurant_booking_details`) (SRS §10.3):** Migrations `0001`–`0028` store stay dates/occupancy and restaurant party/session details in `bookkaro.bookings.selection_json` (`0012:22`) rather than typed, foreign-key-constrained detail tables.
8. **Advisory Availability Does Not Filter Live Restaurant/Salon Capacity (`FR-024`, `FR-071`):** `apps/api/src/booking/availability.service.ts:100-166` returns static eligible tables/staff without filtering by `date`, `resource_reservations`, or `calendar_rules`.
9. **Commercial Issuer/Tax Config & Privacy Retention Purge Job Missing (`FR-006`, `FR-064`, `FR-066`, `NFR-015`):** `issueInvoice` blocks until `billing_issuer_configs` is populated with approved tax treatment; `apps/worker/src/` lacks the 24-hour temporary-upload and privacy retention purge cron job.
10. **W1 Load, DR Restore, Accessibility, and Core UAT Automation Missing (`NFR-001`–`NFR-006`, `NFR-016`, `UAT-06`, `UAT-07`):** No automated W1 load tests, PITR restore drills, WCAG 2.2 AA / axe checks, or live DB tests for cancellation-vs-acceptance races (`UAT-06`) and expired-request recovery (`UAT-07`).

---

## 2. Functional Requirements Matrix (All 80 FRs: FR-001 to FR-080)

### Section 5.1 — Identity and Access (`FR-001` to `FR-006`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-001** | Must / MVP | Customer phone OTP verification before booking; anonymous browsing | `PARTIAL` | `apps/web/src/app/login/page.tsx`, `apps/web/src/components/BookingPhoneVerification.tsx`, `apps/api/src/routes/booking.controller.ts:57` (`phoneVerified` 409 guard), `apps/api/src/routes/public-discovery.controller.ts` | Live SMS OTP delivery requires Supabase Auth + SMS vendor credentials; no `429` rate limit on OTP/auth endpoints. |
| **FR-002** | Must / MVP | Unique Provider ID; single-use expiring staff invitation; forced temp password change | `PARTIAL` | `database/migrations/0003_providers_and_branches.sql` (`provider_ref`), `0004_memberships_and_invitations.sql` (`staff_invitations`), `apps/api/src/routes/provider.controller.ts:327-543` (`token_sha256`, 24h `expires_at`, `consumed_at`) | Temporary-password replacement flow is not implemented (only invitation-link flow exists); no UI for staff invitation management in `LiveWorkspace.tsx`. |
| **FR-003** | Must / MVP | Server-side enforcement of role, provider membership & branch scope | `PARTIAL` | `apps/api/src/auth/auth.guard.ts`, `apps/api/src/auth/permissions.ts:39-216`, all `apps/api/src/routes/*.controller.ts` | `reviews.controller.ts:315` (`appealReview`) omits `branchId` (blocks `BRANCH_MANAGER`); `analytics-privacy.controller.ts:59` lacks UUID pipe on `providerId`; RLS on non-`profiles` tables not tested in `live-db`. |
| **FR-004** | Must / MVP | Admin MFA and session revocation for lost devices / role removal / suspension | `PARTIAL` | `apps/api/src/auth/jwt-verifier.ts` (`aal`), `apps/api/src/auth/auth.guard.ts:105-111` (`revoked_before`), `apps/api/src/routes/profile.controller.ts:119-141` (`POST /v1/auth/logout`), `apps/web/src/components/AdminMfa.tsx` | `DOCUMENT_DOWNLOAD`, `PUBLICATION_MANAGE`, and `INVOICE_READ` are missing from `PRIVILEGED_PLATFORM_ACTIONS` (`permissions.ts:13-37`), allowing `aal1` admin access. No <=30m privileged idle timeout enforced. |
| **FR-005** | Must / MVP | Provider owners invite, deactivate, assign branch roles within plan entitlements | `PARTIAL` | `apps/api/src/routes/provider.controller.ts:271-543`, `apps/api/src/ops/offboarding-privacy.service.ts:178-199` (`assertStaffEntitlementAvailable`) | `assertStaffEntitlementAvailable` is never called in `provider.controller.ts:createInvitation`; `LiveWorkspace.tsx` has no Team/staff management UI. |
| **FR-006** | Must / MVP | Customer profile, optional communication preferences, consent history, export/deletion cases | `PARTIAL` | `database/migrations/0002_profiles_and_sessions.sql`, `0025_offboarding_privacy_saved_and_exports.sql` (`privacy_requests`), `apps/api/src/routes/profile.controller.ts:28,68`, `analytics-privacy.controller.ts` (`POST /v1/me/privacy-requests`) | No customer Profile/Privacy UI route in `apps/web/src/app/`; no automated 24h temp-upload / retention purge job in `apps/worker/src/`. |

### Section 5.2 — Provider Catalogue (`FR-007` to `FR-014`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-007** | Must / MVP | Provider lifecycle (`draft` -> `verification_review` -> `approved` -> `published` -> `suspended`) with publication gate | `PARTIAL` | `database/migrations/0003_providers_and_branches.sql`, `apps/api/src/routes/verification.controller.ts:31-240`, `apps/api/src/catalogue/catalogue-validators.ts` (`evaluatePublicationReadiness`) | Backend lifecycle & readiness gate are implemented; `LiveWorkspace.tsx` has no verification submission or admin verification/publication UI. |
| **FR-008** | Must / MVP | Branch stores independent address, geocoded coordinates, timezone, contact, service area | `PARTIAL` | `database/migrations/0003_providers_and_branches.sql:29,40` (`branches` with `geography(Point,4326)`, `timezone`), `apps/api/src/routes/provider.controller.ts:178,236` | `PATCH /v1/providers/:providerId/branches/:branchId` is **missing** even though `BRANCH_UPDATE` exists in `permissions.ts:164,196`. No live geocoding ambiguity validation. |
| **FR-009** | Must / MVP | Category-specific offerings: hotel room types/rates, restaurant sessions, salon services with INR price basis | `PARTIAL` | `0008_catalogue_shared_and_policies.sql`, `0009_hotel_catalogue_and_inventory.sql`, `0010_restaurant_and_salon_catalogue.sql`, `apps/api/src/routes/catalogue.controller.ts:136-572` | Backend CRUD/validators exist; `LiveWorkspace.tsx` lacks live Offerings configuration UI (only static `Preview.tsx` exists). |
| **FR-010** | Must / MVP | Category-appropriate calendars: hotel nightly stock, restaurant sessions/closures, salon shifts/exceptions | `PARTIAL` | `0009` (`hotel_nightly_inventory`), `0008` (`calendar_rules`), `apps/api/src/routes/catalogue.controller.ts:237,572`, `booking-engine.service.ts:845` | Backend stock & calendar rules exist; `LiveWorkspace.tsx` lacks live Inventory/Calendar UI; closure creation does not automatically flag existing confirmed bookings for resolution. |
| **FR-011** | Must / MVP | Separate public listing media from private verification documents; allowlisted types & sizes | `PARTIAL` | `0006_documents_media_and_audit.sql`, `apps/api/src/config.ts:64-65`, `apps/api/src/storage/file-validation.ts`, `apps/api/src/routes/documents.controller.ts` | Private KYC upload/magic-byte/quarantine/300s signed download exists in API, but `DOCUMENT_DOWNLOAD` lacks `aal2` MFA in `permissions.ts` and requires live Supabase Storage credentials; public listing media upload UI/API is absent. |
| **FR-012** | Must / MVP | Versioned category-specific forms & server validation | `DONE` | `0005_categories_policies_commercial.sql`, `0012_booking_core_and_snapshots.sql` (`category_snapshot`, `selection_json`), `apps/api/src/booking/review.ts`, `booking-engine.service.ts:157-389` | Verified: category-discriminated selection & form-version snapshot validation enforced server-side. |
| **FR-013** | Must / MVP | Changes to verification-sensitive provider info trigger review & preserve prior record | `PARTIAL` | `apps/api/src/routes/provider.controller.ts:135` (`PATCH /v1/providers/:providerId`), `apps/api/src/routes/verification.controller.ts:73`, `0006` (`audit_events`) | `PATCH /v1/providers/:providerId` does not check `expectedVersion` and does not automatically transition a `PUBLISHED`/`APPROVED` provider back to review when `legal_name` changes. |
| **FR-014** | Must / MVP | Listing & booking confirmation expose provider identity, terms & verification badge scope | `DONE` | `apps/api/src/routes/public-discovery.controller.ts:127-200`, `apps/web/src/components/BusinessDetailView.tsx`, `RequestReviewClient.tsx`, `LiveBookingForm.tsx` | Verified: provider identity, verification scope, and snapshotted cancellation/no-show terms are exposed pre-submission and retained in `policy_snapshot`. |

### Section 5.3 — Search and Discovery (`FR-015` to `FR-022`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-015** | Must / MVP | User-selected city/locality/PIN search origin separate from device GPS | `PARTIAL` | `apps/api/src/routes/public-discovery.controller.ts:17-125` (`ST_Distance`/`ST_DWithin` on `originLat`/`originLng`), `apps/web/src/components/SiteHeader.tsx:92-109`, `HomeExperience.tsx` | Manual city selection & PostGIS query exist, but live geocoding of arbitrary locality/PIN text to coordinates is not wired (`BLOCKED_BY_CONFIG`). |
| **FR-016** | Must / MVP | Nearby search requests location permission only on user action & falls back to manual | `DONE` | `apps/web/src/components/HomeExperience.tsx`, `CategoryDiscoveryClient.tsx`, `PublishedDiscovery.tsx` | Verified: geolocation is never requested on mount; manual city/PIN input remains active and usable when denied. |
| **FR-017** | Must / MVP | Default 5 km radius, 10/25/50 km presets, validated custom range | `PARTIAL` | `apps/api/src/catalogue/catalogue-validators.ts` (`validateRadiusKm`), `apps/api/src/routes/public-discovery.controller.ts:36-41`, `HomeExperience.tsx` | API validates `radiusKm` (returns `400`, not `422`); UI custom-radius input & live PostGIS integration test not wired end-to-end. |
| **FR-018** | Must / MVP | Filter by launch category, location, price basis, rating, verification & category availability inputs | `PARTIAL` | `apps/api/src/routes/public-discovery.controller.ts:17-125`, `apps/web/src/components/CategoryDiscoveryClient.tsx`, `PublishedDiscovery.tsx` | `GET /v1/search/providers` filters by category, city, query, and radius, but does **not** filter by hotel stay dates/rooms/guests, restaurant date/time/party, salon service/date/time, price range, or rating. |
| **FR-019** | Must / MVP | Deterministic ranking by relevance, proximity, availability, verification, quality; sponsored label | `PARTIAL` | `apps/api/src/routes/public-discovery.controller.ts:95-110` (`ORDER BY` distance/name) | Deterministic tie-breaking exists on distance/name, but availability/verification/quality scoring weights and sponsored placement labelling are not implemented. |
| **FR-020** | Must / MVP | Exclude unpublished/suspended providers; truthful empty state with broaden options | `DONE` | `0011_milestone3_rls_and_projections.sql` (`bookkaro_public.published_branches`), `public-discovery.controller.ts`, `packages/ui/src/EmptyState.tsx`, `CategoryDiscoveryClient.tsx` | Verified: unpublished/suspended providers are excluded from `published_branches` and direct `GET /branches/:branchId` returns `404`; empty state offers radius/category broadening. |
| **FR-021** | Must / MVP | Provider profile shows category offerings, photos, branch location, distance, terms, verified reviews | `PARTIAL` | `apps/web/src/components/BusinessDetailView.tsx`, `apps/web/src/app/branches/[providerId]/[branchId]/page.tsx`, `apps/api/src/routes/public-discovery.controller.ts:127` | Demo `BusinessDetailView` is complete; live `/branches/[providerId]/[branchId]` (`LiveBookingForm.tsx`) lacks full branch photos, distance display, and verified review summary integration. |
| **FR-022** | Should / MVP | Signed-in customers save/remove favourite providers and view saved list | `PARTIAL` | `0025_offboarding_privacy_saved_and_exports.sql` (`customer_saved_providers`), `apps/api/src/routes/analytics-privacy.controller.ts:59` (`PUT /v1/me/saved-providers/:providerId`) | Backend table and `PUT` toggle exist (missing UUID pipe); **no** `GET /v1/me/saved-providers` list endpoint or Saved UI page/button in `apps/web/src/`. |

### Section 5.4 — Scheduling and Capacity (`FR-023` to `FR-029`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-023** | Must / MVP | Three inventory strategies: hotel nightly quantity, one fitting restaurant table, one eligible salon staff | `DONE` | `0009` (`hotel_nightly_inventory`), `0010` (`restaurant_tables`), `0008` (`capacity_units`, `service_unit_eligibility`), `0013` (`hotel_nightly_allocations`, `resource_reservations`), `apps/api/src/booking/candidates.ts` | Verified: all 3 strategies implemented distinctly; no table summing; `BAY` excluded from launch. |
| **FR-024** | Must / MVP | Availability applies strategy, branch timezone, allocations, turnover, shifts, breaks, closures | `PARTIAL` | `apps/api/src/booking/candidates.ts:22-48`, `apps/api/src/booking/availability.service.ts:1-166` | `candidates.ts` checks `calendar_rules` during acceptance, but `availability.service.ts:100-166` does **not** filter `RESTAURANT_TABLE` or `SALON_APPOINTMENT` by `date`, `resource_reservations`, or `calendar_rules`. |
| **FR-025** | Must / MVP | Capacity reservation authoritative in DB and atomic with booking confirmation | `DONE` | `0009:77` (`CHECK allocated_units <= total_units`), `0013:81` (`EXCLUDE USING gist`), `apps/api/src/booking/booking-engine.service.ts:401-665` | Verified: `ORDER BY stay_date FOR UPDATE` + all-night check + `SAVEPOINT` exclusion handling in one `withTransaction`. (Needs live PostgreSQL run in target env.) |
| **FR-026** | Must / MVP | Off-platform commitments & manual blocks in same authoritative inventory with actor/reason | `PARTIAL` | `0013_booking_allocations_and_blocks.sql:4-87` (`manual_blocks`, `chk_hna_owner_xor`, `chk_rr_owner_xor`), `apps/api/src/routes/booking.controller.ts:211-245`, `booking-engine.service.ts:810-950` | Backend manual block create/release is implemented; `createManualBlock` lacks `Idempotency-Key` support, and `LiveWorkspace.tsx` has no manual-block UI. |
| **FR-027** | Must / MVP | Stored response deadline derived from category/branch policy; zero hold in direct-pay MVP | `PARTIAL` | `apps/api/src/booking/deadline.ts`, `response-policy.ts`, `booking-engine.service.ts:256-263, 450-459` | `REQUESTED` holds zero inventory and checks `response_deadline` against DB time; however `booking-engine.service.ts:256-263` falls back to `DEFAULT_STAFFED_POLICY` for `SALON_APPOINTMENT` when `response_policy` is `NULL` instead of blocking missing policy. |
| **FR-028** | Must / MVP | Timezone-aware instants (`timestamptz`) + explicit local `DATE` for hotel nights | `DONE` | `0009:75` (`stay_date date`), `0012:17` (`timezone_snapshot`), `0013:27` (`stay_date date`), `apps/api/src/catalogue/catalogue-validators.ts` (`enumerateStayDates`) | Verified: `[check_in, check_out)` enumerated in local calendar `DATE` arithmetic without UTC-midnight conversion. |
| **FR-029** | Must / MVP | Permitted amendment validates & atomically replaces category allocation while preserving original on failure | `DONE` | `0015_amendments_and_reschedule.sql`, `apps/api/src/booking/lifecycle.service.ts:390-885`, `lifecycle-validators.ts:23-45` | Verified: `booking_amendments` + `quote_hash` + dual approvals + hotel union-lock net-delta swap + restaurant/salon atomic `UPDATE` preserving original snapshots/allocations on failure. |

### Section 5.5 — Booking Lifecycle (`FR-030` to `FR-041`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-030** | Must / MVP | Pre-submission review & immutable request-time snapshots | `DONE` | `0012_booking_core_and_snapshots.sql:17-22`, `apps/api/src/booking/review.ts`, `booking-engine.service.ts:157-389`, `apps/web/src/components/RequestReviewClient.tsx`, `LiveBookingForm.tsx` | Verified: server recomputes/validates reviewed versions & quote fingerprint and stores immutable snapshots. |
| **FR-031** | Must / MVP | `Idempotency-Key` scoped to authenticated customer & operation; 409 on payload mismatch | `DONE` | `0006_documents_media_and_audit.sql:81-94`, `apps/api/src/booking/idempotency.ts`, `booking-engine.service.ts:82-128` | Verified: `UNIQUE (principal_id, operation, idempotency_key)` + SHA-256 `payload_hash` check returning `409 IDEMPOTENCY_KEY_REUSED`. |
| **FR-032** | Must / MVP | Only authorized provider user accepts/declines unexpired branch request; no routine admin approval | `DONE` | `apps/api/src/auth/permissions.ts` (`BOOKING_DECIDE`), `apps/api/src/booking/booking-engine.service.ts:401-790` | Verified: `SERVICE_STAFF` excluded by default; branch-scoped `BRANCH_MANAGER` / `PROVIDER_OWNER` enforced; no admin approval queue for routine bookings. |
| **FR-033** | Must / MVP | Provider acceptance commits `ACCEPTED` history event, allocations & `CONFIRMED` in one DB transaction | `DONE` | `apps/api/src/booking/booking-engine.service.ts:401-665` | Verified: single `withTransaction` commits allocation, `CONFIRMED` state, `ACCEPTED` `booking_events` row, and `outbox_events` row. |
| **FR-034** | Must / MVP | State machine rejects illegal/stale transitions with `expectedVersion` and retains actor/state/reason | `DONE` | `0012:36-70` (`booking_events` append-only trigger), `booking-engine.service.ts:461-466,730-735`, `lifecycle.service.ts` | Verified: `expectedVersion` checked on all transitions returning `409 VERSION_CONFLICT` with current state/version. |
| **FR-035** | Must / MVP | Customers & providers cancel subject to snapshotted policy; releases inventory once | `DONE` | `apps/api/src/booking/lifecycle.service.ts:140-340`, `lifecycle-validators.ts` | Verified: once-only release of `hotel_nightly_allocations` / `resource_reservations` and idempotent replay on already-cancelled bookings. |
| **FR-036** | Must / MVP | Recoverable scheduled expiry of unaccepted requests using stored `response_deadline` | `DONE` | `apps/worker/src/expiry-job.ts` (`expireOverdueRequests`, `expireOverdueAmendments`), `apps/worker/src/tick.ts` | Verified: PostgreSQL-backed expiry with advisory lock (`pg_try_advisory_xact_lock`) and `REQUESTED` guard; safe across worker restarts. |
| **FR-037** | Must / MVP | Category fulfilment evidence & final bill; customer approval or disputed exception on changed amount | `DONE` | `0016_fulfilment_completion_and_noshow.sql`, `apps/api/src/booking/lifecycle.service.ts:950-1390`, `lifecycle-validators.ts` | Verified: `validateFulfilmentEventOrder`, `validateCompletionEligibility`, `booking_final_bills`, customer approval/dispute path; cleanup/turnover preserved. |
| **FR-038** | Must / MVP | No-show only after category arrival cutoff/grace, with reason & challenge route; no completion commission | `DONE` | `0016_fulfilment_completion_and_noshow.sql`, `apps/api/src/booking/lifecycle.service.ts:1420-1560`, `apps/api/src/commercial/completion-billing.ts` | Verified: category grace/cutoff validated, challenge supported, and `NO_SHOW` excluded from commission accrual. |
| **FR-039** | Must / MVP | Scoped booking histories with timelines & stage-appropriate contact data | `DONE` | `apps/api/src/routes/booking.controller.ts:73-165` (`GET /v1/bookings`, `GET /v1/bookings/:bookingId`), `apps/web/src/components/BookingList.tsx` | Verified: customer sees own, provider sees branch-scoped, `SERVICE_STAFF` denied `BOOKING_READ`. |
| **FR-040** | Must / MVP | Disputes are linked cases without overwriting original booking lifecycle state | `DONE` | `0017_support_tickets_and_rls.sql` (`support_tickets`), `apps/api/src/booking/tickets.service.ts`, `routes/lifecycle.controller.ts:183-209` | Verified: `support_tickets` overlay `bookings` without mutating `bookings.state`. |
| **FR-041** | Must / MVP | Booking changes create durable domain events in same DB transaction for notifications & billing | `PARTIAL` | `0012:72-92` (`outbox_events`), `booking-engine.service.ts:340,616`, `lifecycle.service.ts` | `create`, `accept`, `decline`, `cancel`, `reschedule`, `complete`, `no-show` emit `outbox_events`; `recordFulfilmentEvent`, `submitFinalBill`, and `customerBillDecision` do not emit `outbox_events`. |

### Section 5.6 — Notifications (`FR-042` to `FR-045`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-042** | Must / MVP | Transactional updates for requested/confirmed/declined/expired/rescheduled/cancelled/completed | `PARTIAL` | `0018_notifications_and_reminders.sql`, `apps/api/src/notifications/templates.ts`, `channel-adapter.ts`, `apps/worker/src/inbox.ts` | In-app `in_app_notifications` works; live SMS/email/WhatsApp delivery is `BLOCKED_BY_CONFIG` (`UnconfiguredChannelAdapter`). |
| **FR-043** | Must / MVP | Provider workspace exposes unread requests & response deadlines with reminders/escalation | `PARTIAL` | `apps/worker/src/reminder-job.ts`, `apps/web/src/components/BookingList.tsx`, `apps/web/src/app/notifications/page.tsx` | Backend reminder job & in-app unread count exist; external reminder dispatch is unconfigured and `LiveWorkspace.tsx` has no dedicated unread/escalation queue badge. |
| **FR-044** | Must / MVP | Notification workers retry transient failures, deduplicate & expose dead-letter ops queue | `PARTIAL` | `apps/worker/src/outbox-processor.ts` (exponential backoff, 5 attempts, `dead_lettered_at`), `apps/api/src/routes/notifications.controller.ts` (`GET/POST /operations/notification-deliveries`) | Outbox retries & dedup work for `BOOKING_INBOX`; no worker loop processes `notification_deliveries` for external channels, and no Admin UI exists for the dead-letter queue. |
| **FR-045** | Should / MVP | Localized transactional templates with fallback & PII minimization | `PARTIAL` | `apps/api/src/notifications/templates.ts` (`en-IN` & `hi-IN` templates, HTML escaping) | Templates exist in `apps/api`; not connected to live external channel transport or user locale preference UI. |

### Section 5.7 — Trust and Support (`FR-046` to `FR-050`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-046** | Must / MVP | Only customer with eligible completed booking publishes one review | `PARTIAL` | `0019_reviews_and_moderation.sql` (`UNIQUE (booking_id)`), `apps/api/src/routes/reviews.controller.ts` (`POST /v1/bookings/:bookingId/reviews`) | Backend API & DB constraint exist; **no** review submission UI exists in `apps/web/src/app/bookings/page.tsx` or `BookingList.tsx`. |
| **FR-047** | Should / MVP | Provider reply; admin moderation with recorded reason & appeal trail | `PARTIAL` | `0019_reviews_and_moderation.sql`, `apps/api/src/routes/reviews.controller.ts:150-350` | Backend reply/report/moderate/appeal exist (`appealReview` at `315` has `branchId` bug blocking `BRANCH_MANAGER`); **no** Provider/Admin review moderation UI in `apps/web/`. |
| **FR-048** | Must / MVP | Customers & providers open support cases linked to booking/provider with issue category | `PARTIAL` | `0017_support_tickets_and_rls.sql`, `0020_support_messages_and_trust_rls.sql`, `apps/api/src/routes/lifecycle.controller.ts:183-209`, `tickets.service.ts` | Backend ticket & restricted message APIs exist; **no** Support ticket creation/tracking UI in Customer, Provider, or Admin `LiveWorkspace.tsx`. |
| **FR-049** | Must / MVP | Support records evidence/resolution & requests billing adjustment without editing finance directly | `PARTIAL` | `apps/api/src/booking/tickets.service.ts`, `apps/api/src/routes/finance.controller.ts` (`POST /v1/finance/adjustments/request`), `permissions.ts` | Separation of duties enforced in API; **no** Admin Support/Dispute resolution UI in `apps/web/`. |
| **FR-050** | Must / MVP | Trust admin suspends/reinstates providers with reason while preserving bookings | `PARTIAL` | `apps/api/src/routes/trust.controller.ts:30,99` (`POST /v1/providers/:providerId/suspend|reinstate`) | Backend suspend/reinstate endpoints exist; **no** Admin Trust suspension/reinstatement UI in `apps/web/`. |

### Section 5.8 — Administration and CRM (`FR-051` to `FR-058`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-051** | Must / MVP | Self-registration & sales leads converge on unified onboarding workflow | `PARTIAL` | `0024_crm_leads_and_content.sql` (`crm_leads`), `apps/api/src/ops/crm-onboarding.service.ts`, `routes/ops-crm.controller.ts`, `routes/provider.controller.ts` | Backend CRM lead stages & conversion exist; Admin `LiveWorkspace.tsx` has **no** CRM/onboarding UI (`Preview.tsx` only). |
| **FR-052** | Must / MVP | Onboarding records business identity, address, licence checks & reviewer decision | `PARTIAL` | `0006_documents_media_and_audit.sql`, `apps/api/src/routes/verification.controller.ts:31,73`, `documents.controller.ts` | Backend verification & document review exist; **no** Admin Verification UI in `LiveWorkspace.tsx`, and no automated document-expiry review task in `apps/worker/`. |
| **FR-053** | Must / MVP | Admin manages category availability, supported locations, service rules & policies | `PARTIAL` | `0005`, `0024`, `apps/api/src/ops/content-config.service.ts`, `routes/ops-crm.controller.ts` (`PATCH /v1/ops/config/locations/:locationId`) | Backend config endpoints exist; **no** Admin Categories/Cities/Policies UI in `LiveWorkspace.tsx`. |
| **FR-054** | Must / MVP | Finance assigns one active commercial plan per effective period with snapshots | `DONE` | `0021_commercial_plans_and_agreements.sql` (`tstzrange` exclusion `23P01`), `apps/api/src/commercial/agreements.service.ts`, `routes/commercial.controller.ts` | Verified: overlapping active agreements rejected by DB constraint; request creation snapshots active agreement. |
| **FR-055** | Must / MVP | Platform ops views booking activity, response queues & support status with scoped filters/exports | `PARTIAL` | `apps/api/src/routes/booking.controller.ts`, `analytics-privacy.controller.ts` (`POST /v1/ops/exports`), `apps/web/src/components/ReportDownload.tsx` | Export download is wired in `LiveWorkspace.tsx`, but Admin `LiveWorkspace.tsx` has **no** live Booking Oversight or unanswered-request aging queue UI. |
| **FR-056** | Must / MVP | Append-only audit record for privileged changes | `PARTIAL` | `0006_documents_media_and_audit.sql:47-79` (`trg_audit_no_update`), `apps/api/src/audit/audit.service.ts` | Append-only `audit_events` works for verification/trust/finance/manual blocks, but `createBookingRequest`/`acceptBookingRequest`/`declineBookingRequest` do not write `audit_events`, and Admin `LiveWorkspace.tsx` has no Audit Log viewer UI. |
| **FR-057** | Should / MVP | Admin manages help content, category landing content & promotions via draft/review/publish | `PARTIAL` | `0024_crm_leads_and_content.sql` (`editorial_content`), `apps/api/src/ops/content-config.service.ts`, `routes/ops-crm.controller.ts` | Backend draft/publish exists; **no** Admin Content UI and **no** public Help/Promotions rendering in `apps/web/`. |
| **FR-058** | Must / MVP | Provider deactivation preserves records & manages unresolved commitments | `PARTIAL` | `0025_offboarding_privacy_saved_and_exports.sql` (`provider_offboarding_cases`), `apps/api/src/ops/offboarding-privacy.service.ts`, `routes/ops-crm.controller.ts` | Backend initiate/finalize offboarding exists; **no** Admin Offboarding UI in `LiveWorkspace.tsx`. |

### Section 5.9 — Provider Billing (`FR-059` to `FR-066`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-059** | Must / MVP | Agreement specifies monthly subscription OR per-completed-booking commission (no unapproved hybrid) | `DONE` | `0021_commercial_plans_and_agreements.sql` (`mode IN ('SUBSCRIPTION','COMMISSION')`), `apps/api/src/commercial/agreements.service.ts` | Verified: DB check constraint & service enforce single mode and signed activation. |
| **FR-060** | Must / MVP | Subscription billing generates one invoice per provider, plan version & period with grace handling | `PARTIAL` | `0022_financial_ledger_and_invoices.sql`, `apps/api/src/commercial/billing.service.ts`, `routes/finance.controller.ts` | Backend idempotent subscription billing run exists; **no** automated scheduled monthly billing cron in `apps/worker/src/` and **no** Admin Billing UI. |
| **FR-061** | Must / MVP | Commission uses request-time agreement, category eligible base, exact integer/decimal rounding | `DONE` | `apps/api/src/commercial/money-engine.ts` (`normalizeRateToFraction`, `calculateCommissionMinor`), `completion-billing.ts` | Verified: exact integer paise + `NUMERIC` rate fraction; uses `agreement_snapshot`. |
| **FR-062** | Must / MVP | Commission accrues once per eligible completed booking; declines/expiries/cancels/no-shows excluded | `DONE` | `0022_financial_ledger_and_invoices.sql` (`uq_fle_one_commission_per_booking`), `apps/api/src/commercial/completion-billing.ts`, `apps/worker/src/billing-consumer.ts` | Verified: outbox consumer accrues once for `COMPLETED` and excludes non-completed states. |
| **FR-063** | Must / MVP | Offline payment completion evidence & final bill support reconciliation, exceptions & disputes | `PARTIAL` | `0016` (`booking_final_bills`), `0023_receipts_reconciliation_and_rls.sql` (`billing_exceptions`, `billing_disputes`), `apps/api/src/commercial/billing.service.ts` | Backend reconciliation & exception tables/APIs exist; **no** Finance Exception/Reconciliation UI in `apps/web/`. |
| **FR-064** | Must / MVP | Providers see monthly invoices/commission statements with lines, credits, due dates & dispute status | `PARTIAL` | `apps/api/src/routes/finance.controller.ts` (`GET /v1/finance/invoices/:invoiceId/document`, `POST .../billing-disputes`) | Backend endpoints exist (blocked on `billing_issuer_configs`); **no** Provider Statements UI in `LiveWorkspace.tsx`. |
| **FR-065** | Must / MVP | Finance records invoice payments, credits & reconciliation decisions with unique references | `PARTIAL` | `0023_receipts_reconciliation_and_rls.sql` (`provider_receipts`, `receipt_allocations`, `financial_adjustments`), `apps/api/src/routes/finance.controller.ts` | Backend receipt/allocation/reversal/adjustment APIs exist; **no** Finance UI in Admin `LiveWorkspace.tsx`. |
| **FR-066** | Must / MVP | Separate customer service charges, provider subscription/commission charges & tax lines | `PARTIAL` | `0022_financial_ledger_and_invoices.sql` (`billing_issuer_configs`), `apps/api/src/commercial/billing.service.ts:212-241` | Data model & API separate charges cleanly, but live issuance is blocked until `billing_issuer_configs` has an approved legal issuer & tax configuration. |

### Section 5.10 — Analytics and Reporting (`FR-067` to `FR-068`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-067** | Must / MVP | Role-scoped dashboards report providers, searches, requests, acceptance, completion, response times, repeats, revenue | `PARTIAL` | `apps/api/src/ops/analytics-export.service.ts`, `routes/analytics-privacy.controller.ts` (`GET /v1/ops/analytics/metrics`), `apps/web/src/components/LiveWorkspace.tsx:57-70` | Admin `LiveWorkspace.tsx` shows basic summary counts from `/ops/analytics/metrics`, but lacks per-category breakdown (room-nights vs diners vs appointments), search-to-request conversion, response-time distributions, and Provider Overview KPIs. |
| **FR-068** | Should / MVP | Scoped operational/finance CSV exports with filters, period, timezone, timestamp & formula neutralization | `PARTIAL` | `0028_export_snapshots.sql`, `apps/api/src/ops/export-reports.ts` (`sanitizeCsvTextCell`), `routes/analytics-privacy.controller.ts`, `apps/web/src/components/ReportDownload.tsx` | Backend `REPEATABLE READ` export + CSV formula neutralization + `ReportDownload.tsx` work; large async background export job is not wired in `apps/worker/`. |

### Section 5.11 — Later Platform Extensions (`FR-069`, `FR-072`–`FR-077`, `FR-080`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-069** | Later / Phase 2 | Online-payment gateway orders, webhooks, idempotent capture/refunds, timed holds | `LATER` | `packages/contracts/src/booking.ts` (`PAY_AT_PROVIDER`) | Correctly deferred to Phase 2. |
| **FR-072** | Later / Phase 3 | Healthcare appointment workflow (excluding clinical records) | `LATER` | `0005_categories_policies_commercial.sql`, `ops/content-config.service.ts` (`assertLaunchCategoryOnly`) | Correctly deferred and blocked from MVP booking. |
| **FR-073** | Later / Phase 3 | Cab/taxi workflow (estimate vs confirmed quotation) | `LATER` | `assertLaunchCategoryOnly` | Correctly deferred and blocked from MVP booking. |
| **FR-074** | Later / Phase 3 | Event/banquet enquiry, quotation & venue capacity workflow | `LATER` | `assertLaunchCategoryOnly` | Correctly deferred and blocked from MVP booking. |
| **FR-075** | Later / Phase 3 | Home-service address serviceability & technician allocation | `LATER` | `assertLaunchCategoryOnly` | Correctly deferred and blocked from MVP booking. |
| **FR-076** | Later / Phase 3 | Travel/tourism itinerary enquiry & quotation workflow | `LATER` | `assertLaunchCategoryOnly` | Correctly deferred and blocked from MVP booking. |
| **FR-077** | Later / Phase 3 | Optional Hindi/English AI & voice assistant via authorized APIs | `LATER` | N/A | Correctly deferred; all MVP flows operate without AI. |
| **FR-080** | Later / Phase 3 | Vehicle-care service bay/staff workflow | `LATER` | `0008` (`BAY` capacity unit kind), `assertLaunchCategoryOnly` | Correctly hidden/unavailable in 3-category MVP. |

### Section 5.12 — Launch Category Workflows (`FR-070` to `FR-071`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-070** | Must / MVP | MVP Hotel workflow: room type, room count, guests, local check-in/out dates, stay quote, atomic all-night reserve | `PARTIAL` | `0009`, `0013`, `apps/api/src/booking/booking-engine.service.ts:491-539`, `lifecycle.service.ts:748-843`, `apps/web/src/components/RequestReviewClient.tsx:303-375`, `LiveBookingForm.tsx:178-219` | Backend atomic all-night allocation & demo/live request forms exist; missing typed `hotel_stay_details` table and live Provider Hotel Inventory/Rate Plan management UI. |
| **FR-071** | Must / MVP | MVP Restaurant workflow: date/time, party size, seating preference, one fitting physical table + turnover | `PARTIAL` | `0010`, `0013`, `0026`, `apps/api/src/booking/candidates.ts:12-20`, `booking-engine.service.ts:545-582`, `RequestReviewClient.tsx:377-424`, `LiveBookingForm.tsx:196-207` | Backend one-table fit & turnover exclusion exist; missing typed `restaurant_booking_details` table, `seatingPreference` input in `LiveBookingForm.tsx`, live advisory table filtering in `availability.service.ts`, and live Provider Table/Session UI. |

### Section 5.13 — Localization (`FR-078`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-078** | Should / MVP | Core customer & provider flows support English and Hindi with INR & branch-local times | `MISSING` | `packages/ui/src/tokens.css:47` (`Noto Sans Devanagari` font fallback), `apps/api/src/notifications/templates.ts` (`hi-IN` templates) | `apps/web/src/app/layout.tsx:12` hardcodes `<html lang="en">`; zero locale switcher, zero Hindi UI translation keys/strings across customer/provider pages. |

### Section 5.14 — Public Discoverability (`FR-079`)

| FR ID | Priority / Scope | Requirement Summary | Status | Codebase Evidence (Exact File Paths / Routes / Models) | Exact Gap / What Is Missing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FR-079** | Must / MVP | Public metadata, canonical URLs, sitemap/robots, structured data; private workspaces authenticated & `noindex` | `PARTIAL` | `apps/web/src/app/robots.ts`, `sitemap.ts`, `admin/layout.tsx`, `provider/layout.tsx`, `bookings/layout.tsx`, `notifications/layout.tsx` (`robots: { index: false, follow: false }`) | Private `noindex` and `robots.ts`/`sitemap.ts` exist; public pages lack canonical URLs, JSON-LD structured data, and dynamic sitemap entries for published `/branches/[providerId]/[branchId]` pages. |

**FR Count Summary (80 Total):**
- **66 MVP `Must`:** **27 DONE**, **39 PARTIAL**, **0 MISSING**
- **6 MVP `Should`:** **0 DONE**, **5 PARTIAL**, **1 MISSING** (`FR-078`)
- **8 Later (Phase 2–3):** **8 LATER**

---

## 3. Three-Category Inventory & Database Integrity Audit (SRS Section 10)

### 3.1 Hotels (`HOTEL_STAY`)
- **`hotel_room_types`** (`database/migrations/0009_hotel_catalogue_and_inventory.sql:4-22`): Scoped FK `fk_room_branch_provider` to `branches(id, provider_id)`, `UNIQUE (id, provider_id, branch_id)`, `max_adults >= 1`, `max_children >= 0`.
- **`hotel_rate_plan_versions`** (`0009:24-44`): `nightly_rate_minor bigint`, `currency char(3) DEFAULT 'INR' CHECK (currency = 'INR')`, `UNIQUE (room_type_id, version)`. Protected by immutability trigger `trg_immutable_published_rate` (`0009:64-68`).
- **`hotel_nightly_inventory`** (`0009:70-84`): Uses `stay_date date NOT NULL` (local calendar `DATE`, never UTC midnight), `CHECK (total_units >= 0)`, `CHECK (allocated_units >= 0 AND allocated_units <= total_units)`, `UNIQUE (room_type_id, stay_date)`.
- **`hotel_stay_details` (GAP):** **Missing** from migrations `0001`–`0028`. Hotel stay parameters (`roomTypeId`, `roomCount`, `adults`, `children`, `checkInDate`, `checkOutDate`) are stored in `bookkaro.bookings.selection_json` (`jsonb`, `0012:22`) rather than a typed table with `check_out_date > check_in_date` DB check constraints.
- **`hotel_nightly_allocations`** (`0013_booking_allocations_and_blocks.sql:22-50`): Named `hotel_nightly_allocations` (SRS calls it `hotel_night_allocations`). Has `stay_date date`, `units integer CHECK (units >= 1)`, `released_at timestamptz NULL`, `chk_hna_owner_xor` (`booking_id` XOR `manual_block_id`), and partial index `idx_hna_active_lookup`.
- **Ordered Row Locking & All-Night Atomicity:**
  - `booking-engine.service.ts:491-502` (`acceptBookingRequest`) and `845-856` (`createManualBlock`) lock `hotel_nightly_inventory` with `ORDER BY stay_date ASC FOR UPDATE`.
  - `booking-engine.service.ts:504-539` checks `invRes.rows.length !== dates.length` and `total_units - allocated_units < roomCount` across every night before mutating counters or inserting `hotel_nightly_allocations` inside `this.db.withTransaction`.
  - `lifecycle.service.ts:748-843` + `lifecycle-validators.ts:23-45` (`computeHotelNetDeltaPlan`) locks the union of old and new buckets (`FOR UPDATE`), credits `thisBookingCurrentUnits`, applies net deltas, archives old allocations, and inserts new ones atomically. *(Minor latent divergence: `lifecycle.service.ts:772` sorts by `roomTypeId:stayDate`, while `computeHotelNetDeltaPlan` sorts by `stayDate:roomTypeId` — harmless while bookings are single-room-type).*

### 3.2 Restaurants (`RESTAURANT_TABLE`)
- **`restaurant_tables`** (`0010_restaurant_and_salon_catalogue.sql:4-20`): `seating_capacity integer CHECK (seating_capacity >= 1)` (SRS names it `seat_capacity`). Synced into `bookkaro.capacity_units` (`kind = 'TABLE'`) via `sync_restaurant_capacity` trigger (`0026:1-18`).
- **Single-Table Fit (No Summing):** `candidates.ts:12-20` queries `t.seating_capacity >= $3 ORDER BY t.seating_capacity, t.id`; `availability.service.ts:116-120` enforces `t.seating_capacity >= $2` and `$2 BETWEEN s.min_party_size AND s.max_party_size`. No table-summing logic exists.
- **`restaurant_session_rules`** (`0010:22-45`): Enforces `duration_minutes > 0`, `turnover_minutes >= 0`, `min_party_size >= 1`, `max_party_size >= min_party_size`. Turnover is added to `occupiedEnd` in `review.ts:57-58`, `booking-engine.service.ts:545-547`, and `lifecycle.service.ts:852,866`.
- **`restaurant_booking_details` (GAP):** **Missing** from migrations `0001`–`0028`; stored in `bookkaro.bookings.selection_json` (`0012:22`).
- **Interval Overlap Exclusion:** `0001_extensions_and_schemas.sql:5` enables `btree_gist`. `0013:53-87` defines `resource_reservations` with `occupied_range tstzrange NOT NULL`, `chk_rr_nonempty_half_open`, `chk_rr_owner_xor` (`booking_id` XOR `manual_block_id`), `EXCLUDE USING gist (capacity_unit_id WITH =, occupied_range WITH &&) WHERE (released_at IS NULL)`, and `uq_rr_active_booking`. Both bookings and manual walk-in blocks (`booking-engine.service.ts:560-572, 888-901`) share this exclusion constraint and handle SQLSTATE `23P01`.

### 3.3 Salon & Spa (`SALON_APPOINTMENT`)
- **`capacity_units` (`STAFF`) & `service_unit_eligibility`** (`0008_catalogue_shared_and_policies.sql:26-56`): Enforces `kind IN ('STAFF', 'TABLE', 'ROOM_POOL')` and `PRIMARY KEY (service_id, capacity_unit_id)` with scoped provider/branch FKs.
- **Duration, Buffers & `calendar_rules`** (`0008:11-13, 58-79`): `duration_minutes > 0`, `buffer_before_minutes >= 0`, `buffer_after_minutes >= 0`. `candidates.ts:22-48` evaluates `WEEKLY_SHIFT`, `BREAK`, `DATE_EXCEPTION`, `CLOSURE`, and `STAFF_LEAVE` in branch-local timezone.
- **Overlap Exclusion:** Uses `resource_reservations` GiST exclusion (`0013:81`) via `SAVEPOINT sp_alloc` (`booking-engine.service.ts:557-582`) and atomic `UPDATE` (`lifecycle.service.ts:855-876`).

### 3.4 Shared Core Invariants
- **`REQUESTED` Zero Hold & Atomic `CONFIRMED`:** `createBookingRequest` (`booking-engine.service.ts:157-389`) writes only `bookings`, `booking_events`, and `outbox_events` (`capacityReserved: false`). `acceptBookingRequest` (`401-665`) allocates inventory, sets `CONFIRMED`, appends `ACCEPTED` `booking_events`, inserts `outbox_events`, and completes `idempotency_records` in one `withTransaction`.
- **Optimistic Locking & Idempotency:** `expectedVersion` checked across all state-changing booking/lifecycle/ticket commands (`409 VERSION_CONFLICT`). `Idempotency-Key` + SHA-256 `payload_hash` (`0006:81-94`, `idempotency.ts:17-20`) returns `409 IDEMPOTENCY_KEY_REUSED` on payload mismatch.
- **Immutable Snapshots & Amendments:** `0012:17-22` stores `timezone_snapshot`, `price_snapshot`, `policy_snapshot`, `agreement_snapshot`, `category_snapshot`, `selection_json`; `0015_amendments_and_reschedule.sql` tracks `booking_amendments` separately.
- **Money & Audit/Outbox:** Money stored in `bigint` INR paise; `audit_events` (`0006:47-79`) and `booking_events` (`0012:36-70`) are trigger-protected append-only; `outbox_events` (`0012:72-92`) is written in-transaction. *(Gap: `create/accept/decline` in `booking-engine.service.ts` do not write `audit_events`; `fulfilment/final-bill/customer-decision` in `lifecycle.service.ts` do not write `outbox_events`.)*
- **PostGIS Search:** `branches.location geography(Point, 4326)` with GiST index (`0003:29,40`); `public-discovery.controller.ts:72-84` uses `ST_Distance` and `ST_DWithin` only on explicit `originLat`/`originLng`, preserving city search independently.

---

## 4. API Contracts, Auth & Tenant Isolation Audit (SRS Sections 3 & 11)

### 4.1 Representative REST Endpoints (SRS Section 11.2)

Global prefix `/v1` (`apps/api/src/application.ts:23`). **Systemic Error Contract Gaps:** `422 UnprocessableEntityException` and `429 TooManyRequestsException` are **not implemented anywhere** in `apps/api/src/` (validation errors return `400 BadRequestException`; no rate limiter is wired).

| # | SRS §11.2 Endpoint | Implemented Route & Controller | Auth Guard | Idempotency / `expectedVersion` | Status & Gaps |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `GET /v1/search/providers` | `GET /v1/search/providers` (`public-discovery.controller.ts:17`) | Public | N/A | `PARTIAL`: Missing category date/party/service availability filters & `422`/`429`. |
| 2 | `GET /v1/providers/{providerId}/branches/{branchId}` | `GET /v1/providers/:providerId/branches/:branchId` (`public-discovery.controller.ts:127`) | Public | N/A | `DONE` (returns `404` if unpublished). |
| 3 | `GET /v1/branches/{branchId}/availability` | `GET /v1/branches/:branchId/availability` (`booking.controller.ts:36`) | Public | N/A | `PARTIAL`: Restaurant/Salon ignore `date`, `resource_reservations`, and `calendar_rules`. |
| 4 | `POST /v1/bookings` | `POST /v1/bookings` (`booking.controller.ts:57`) | `SupabaseAuthGuard` | `Idempotency-Key` | `DONE` (also checks `phoneVerified`). |
| 5 | `GET /v1/bookings` | `GET /v1/bookings` (`booking.controller.ts:73`) | `SupabaseAuthGuard` | N/A | `DONE` (customer own or branch-scoped `BOOKING_READ`). |
| 6 | `GET /v1/bookings/{bookingId}` | `GET /v1/bookings/:bookingId` (`booking.controller.ts:107`) | `SupabaseAuthGuard` | N/A | `DONE` (`404` if missing/out of scope). |
| 7 | `POST /v1/bookings/{bookingId}/accept` | `POST /v1/bookings/:bookingId/accept` (`booking.controller.ts:177`) | `SupabaseAuthGuard` | `Idempotency-Key` + `expectedVersion` | `DONE`. |
| 8 | `POST /v1/bookings/{bookingId}/decline` | `POST /v1/bookings/:bookingId/decline` (`booking.controller.ts:194`) | `SupabaseAuthGuard` | `Idempotency-Key` + `expectedVersion` | `DONE`. |
| 9 | `POST /v1/bookings/{bookingId}/cancel` | `POST /v1/bookings/:bookingId/cancel` (`lifecycle.controller.ts:55`) | `SupabaseAuthGuard` | `Idempotency-Key` + `expectedVersion` | `DONE`. |
| 10 | `POST /v1/bookings/{bookingId}/reschedule` | `POST /v1/bookings/:bookingId/reschedule` (`lifecycle.controller.ts:117`) | `SupabaseAuthGuard` | `Idempotency-Key` + `expectedVersion` | `DONE`. |
| 11 | `POST /v1/bookings/{bookingId}/complete` | `POST /v1/bookings/:bookingId/complete` (`lifecycle.controller.ts:163`) | `SupabaseAuthGuard` | `Idempotency-Key` + `expectedVersion` | `DONE`. |
| 12 | `POST /v1/bookings/{bookingId}/no-show` | `POST /v1/bookings/:bookingId/no-show` (`lifecycle.controller.ts:173`) | `SupabaseAuthGuard` | `Idempotency-Key` + `expectedVersion` | `DONE`. |
| 13 | `POST /v1/branches/{branchId}/blocks` | `POST /v1/providers/:providerId/branches/:branchId/blocks` (`booking.controller.ts:211`) | `SupabaseAuthGuard` | **Missing `Idempotency-Key`** | `PARTIAL`: Different path prefix (`/providers/:providerId/...`) and no `Idempotency-Key`. |
| 14 | `POST /v1/provider-onboarding/applications` | `POST /v1/providers/draft` (`provider.controller.ts:41`) + `POST /v1/ops/crm/leads` (`ops-crm.controller.ts`) | `SupabaseAuthGuard` | Missing `Idempotency-Key` on draft | `PARTIAL`: Split across `/providers/draft` and `/ops/crm/leads` without `Idempotency-Key`. |
| 15 | `POST /v1/providers/{providerId}/verification-decisions` | `POST /v1/providers/:providerId/verification/decisions` (`verification.controller.ts:73`) | `SupabaseAuthGuard` | `expectedVersion` (no `Idempotency-Key`) | `PARTIAL`: Enforces `aal2` MFA; missing `Idempotency-Key`. |
| 16 | `POST /v1/tickets` | `POST /v1/tickets` (`lifecycle.controller.ts:183`) | `SupabaseAuthGuard` | `Idempotency-Key` | `DONE`. |
| 17 | `POST /v1/bookings/{bookingId}/reviews` | `POST /v1/bookings/:bookingId/reviews` (`reviews.controller.ts`) | `SupabaseAuthGuard` | `Idempotency-Key` | `DONE`. |
| 18 | `GET /v1/providers/{providerId}/invoices` | `GET /v1/finance/invoices/:invoiceId/document` & `GET /v1/finance/reports/summary` (`finance.controller.ts`) | `SupabaseAuthGuard` | N/A | `PARTIAL`: No `GET /v1/providers/:providerId/invoices` list route; `INVOICE_READ` lacks `aal2` MFA for platform finance. |
| 19 | `PUT /v1/branches/{branchId}/hotel-inventory` | `PUT /v1/providers/:providerId/branches/:branchId/hotel/stock` (`catalogue.controller.ts:237`) | `SupabaseAuthGuard` | `expectedVersions` (no `Idempotency-Key`) | `DONE` (scoped path under `/providers/:providerId`). |
| 20 | `PUT /v1/branches/{branchId}/restaurant-tables/{tableId}` | `POST /v1/providers/:providerId/branches/:branchId/restaurant/tables` (`catalogue.controller.ts:390`) | `SupabaseAuthGuard` | Missing `expectedVersion` / `PUT` update | `PARTIAL`: Only `POST` create exists; no `PUT`/`PATCH` update for existing tables. |
| 21 | `POST /v1/bookings/{bookingId}/amendments` | `POST /v1/bookings/:bookingId/amendments` (`lifecycle.controller.ts:65`) | `SupabaseAuthGuard` | `Idempotency-Key` | `DONE`. |
| 22 | `POST /v1/bookings/{bookingId}/amendments/{amendmentId}/approve` | `POST /v1/bookings/:bookingId/amendments/:amendmentId/approve` (`lifecycle.controller.ts:100`) | `SupabaseAuthGuard` | `Idempotency-Key` | `DONE`. |

*(Additional missing route noted: `PATCH /v1/providers/:providerId/branches/:branchId` is not implemented despite `BRANCH_UPDATE` existing in `permissions.ts:164,196`.)*

### 4.2 Role & Branch RBAC, Admin MFA, Invitations & Storage Isolation
- **Roles Implemented** (`packages/contracts/src/auth.ts:3-12`, `apps/api/src/auth/permissions.ts:39-216`): `CUSTOMER`, `PROVIDER_OWNER`, `BRANCH_MANAGER` (covers receptionist duties), `SERVICE_STAFF`, `SALES_ONBOARDING`, `VERIFICATION_ADMIN`, `SUPPORT_AGENT`, `FINANCE_ADMIN`, `SUPER_ADMIN`.
- **Server-Side Scope Enforcement:** `SERVICE_STAFF` (`permissions.ts:209-215`) is restricted to `BRANCH_READ` and denied `BOOKING_DECIDE`/`BOOKING_READ`. `BRANCH_MANAGER` (`permissions.ts:189-207`) strictly requires `scope.branchId && membership.branchId === scope.branchId`.
  - **Bug:** `reviews.controller.ts:315` (`appealReview`) calls `authorizeOrThrow(principal, 'BOOKING_READ', { providerId: row.provider_id })` without `branchId`, preventing `BRANCH_MANAGER` from appealing branch reviews.
- **Admin MFA (`aal2`) & Session Revocation:** `jwt-verifier.ts` extracts `aal`; `auth.guard.ts:105-111` rejects `claims.iat < revokedBeforeSec` with `401`; `POST /v1/auth/logout` sets `revoked_before = now()`.
  - **MFA Gap:** `DOCUMENT_DOWNLOAD`, `PUBLICATION_MANAGE`, and `INVOICE_READ` are **not** in `PRIVILEGED_PLATFORM_ACTIONS` (`permissions.ts:13-37`), permitting `aal1` platform admin access.
- **Staff Invitations (`provider.controller.ts:327-543`):** Single-use (`consumed_at`), 24h expiry (`expires_at`), SHA-256 `token_sha256`, recipient-bound (`phoneMatch || emailMatch`), blocks revoked membership replay. **Gap:** `assertStaffEntitlementAvailable` (`ops/offboarding-privacy.service.ts:178-199`) is never called when creating invitations.
- **Private KYC Bucket vs Public Media:** `config.ts:64-65` separates `private-evidence` and `public-media`. `documents.controller.ts` & `storage/file-validation.ts` enforce opaque `private/${providerId}/${uuid}.${ext}` keys, 10 MiB limit, magic-byte validation (`%PDF-`, JPEG, PNG), quarantine on mismatch, 300s signed download URLs, and `PRIVATE_DOCUMENT_ACCESSED` audit events.

---

## 5. UI/UX & Visual Design System Audit (SRS Section 12.4–12.10)

### 5.1 Design Tokens & Visual Prohibitions
- **Token Palette (`packages/ui/src/tokens.css:3-43`):** Uses matte warm neutrals + forest green. Note minor hex drift from `AGENTS.md` / SRS §12.4:
  - Canvas: `--bk-canvas: #F8F4EC` (`tokens.css:3`; SRS specifies `#F5F3EC`).
  - Surface: `--bk-surface: #FFFFFF` (`tokens.css:4`; SRS specifies `#FFFEFA`; `icon.svg:10` uses `#FFFEFA`).
  - Primary: `--bk-primary: #174D3B` (`tokens.css:7`; SRS specifies `#28523D`; `icon.svg:2` uses `#28523D`).
  - Text: `--bk-text: #252722` (`tokens.css:13`; SRS specifies `#232923`).
  - Accent: `--bk-accent: #C98B43` (`tokens.css:15`; SRS specifies `#94632C`).
- **Prohibitions Check:** **0** blue/navy accents, **0** `backdrop-blur` glassmorphism, **0** `linear-gradient`/`radial-gradient`/`conic-gradient`, and **0** neon glows across `packages/ui/src/` and `apps/web/src/`.
- **Touch Targets & Typography:** `Plus Jakarta Sans` + `Noto Sans Devanagari` + `DM Serif Display` (`tokens.css:46-48`). `.bk-btn` (`144`) and `.bk-input, .bk-select` (`265`) enforce `min-height: 44px`. *(Minor gap: `.bk-live-form input:not([type=checkbox]), .bk-live-form select` at `tokens.css:410` uses `padding: .65rem` without explicit `min-height: 44px`.)*

### 5.2 Honest Status UX, Mobile Destination & 3 Category Request Forms
- **Honest Status UX:** `StatusBadge.tsx`, `demo-adapter.ts:148-149`, `RequestReviewClient.tsx:208`, `LiveBookingForm.tsx:146-150`, and `BookingList.tsx:39-41` explicitly distinguish `REQUESTED` ("Awaiting provider confirmation") from `CONFIRMED`. `BusinessDetailView.tsx:325` shows `"Reviews: No reviews yet."` without inventing ratings.
- **Persistent Mobile Destination:** `SiteHeader.tsx:92-109` renders `selectedCity` inside the sticky header outside `.bk-header-desktop-nav` (hidden below 900px) so it stays visible on mobile.
- **3 Distinct Category Request Forms:**
  - Demo (`RequestReviewClient.tsx:303-492`): Full distinct forms for `HOTEL_STAY` (check-in/out, room type, rooms, adults, children), `RESTAURANT_TABLE` (date, session, party size, seating preference), and `SALON_APPOINTMENT` (service, date, time, staff preference).
  - Live (`LiveBookingForm.tsx:155-269`): Conditional fields exist for all 3 categories, **except** `seatingPreference` (`75`) and `staffPreference` (`83`) are hardcoded to `''` with no UI inputs.

### 5.3 Workspace Completeness
- **Customer PWA:**
  - **Present:** Home (`/`), Category Discovery (`/hotels`, `/restaurants`, `/salon-spa`), Business Detail (`/business/[slug]`, `/branches/[providerId]/[branchId]`), Request Review, Bookings (`/bookings`), Notifications (`/notifications`), Login (`/login`), `robots.ts`, `sitemap.ts`, `noindex` on private layouts.
  - **Missing:** Saved providers (`/saved`), Help, Profile/Privacy/Consent/Export/Deletion UI, Hindi locale switcher (`<html lang="en">` hardcoded), and Footer links for About, Contact, Privacy, Terms (`SiteFooter.tsx`).
- **Provider Portal (`/provider`):**
  - `Preview.tsx` (demo-only) has 6 local tabs (`QUEUE`, `OFFERINGS`, `INVENTORY`, `POLICIES`, `READINESS`, `BILLING`).
  - `LiveWorkspace.tsx` (live `/v1`) **only** wires `ProviderRegistration`, membership scope switcher, `ReportDownload`, and `BookingList` (`accept`/`decline`). Missing in live UI: Overview KPIs, Hotel/Restaurant/Salon inventory & calendar managers, manual blocks UI, Offerings/Policies/Readiness, Team/branches, Statements, Support, Settings.
- **Admin Console (`/admin`):**
  - `Preview.tsx` (demo-only) has static placeholder cards for `CRM`, `CONFIG`, `OFFBOARDING`, `FINANCE`, `ANALYTICS` and a demo onboarding table.
  - `LiveWorkspace.tsx` (live `/v1`) **only** wires `AdminMfa` (`aal2`), `/ops/analytics/metrics` summary counts, and `ReportDownload`. Missing in live UI: CRM/onboarding, Verification review, Listings/categories, Cities, Booking oversight, Support/disputes, Billing/reconciliation, Content, Roles/audit log viewer.

---

## 6. NFRs (NFR-001 to NFR-024) & UAT Scenarios (UAT-01 to UAT-26) Coverage

### 6.1 Non-Functional Requirements (`NFR-001` to `NFR-024`)

| NFR ID | Quality Area | Status | Codebase / Test Evidence & Exact Gap |
| :--- | :--- | :--- | :--- |
| **NFR-001** | Search performance (`p95 <= 800 ms` W1) | `MISSING` | No W1 load test or search latency benchmark exists in `tests/`. |
| **NFR-002** | Availability performance (`p95 <= 700 ms` W1) | `MISSING` | No W1 load test; `availability.service.ts` also skips live restaurant/salon DB interval checks. |
| **NFR-003** | Command performance (`p95 <= 1,000 ms` W1) | `MISSING` | No W1 load test in `tests/`. |
| **NFR-004** | Mobile UI performance (`LCP <= 2.5 s`, `CLS <= 0.1`) | `MISSING` | No browser performance trace or Lighthouse/Web Vitals suite in `tests/`. |
| **NFR-005** | Service availability (`SLO >= 99.5%` probes) | `MISSING` | No regional synthetic probe scripts or availability SLO monitoring in repo. |
| **NFR-006** | Disaster recovery (`RPO <= 15m`, `RTO <= 4h`) | `MISSING` | No backup/PITR restore drill scripts or verification evidence in `tests/`. |
| **NFR-007** | Transactional integrity (no oversell/duplicates) | `PARTIAL` | `tests/live-db-concurrency-rls.test.ts` & `tests/live-booking-flow.test.mjs` test 100-concurrent acceptances across all 3 categories (unexecuted locally without DB); concurrent commission accrual & hotel reschedule/cancel races not tested. |
| **NFR-008** | Async reliability (30m worker outage/replay) | `PARTIAL` | `milestone4-booking.test.ts` (backoff) & `live-booking-flow.test.mjs` (outbox drain); no 30-min outage/restart drill or billing-consumer replay test. |
| **NFR-009** | Application security assurance (OWASP ASVS 5.0.0) | `PARTIAL` | Unit RBAC/JWT (`milestone2`–`8`), XSS/CSV sanitization, static checks (`milestone9`), HTTP auth (`unified-web.test.mjs`); no ASVS control matrix verification, secret scan, or pentest. |
| **NFR-010** | Auth & session security (100% MFA, 24h invite, revocation) | `PARTIAL` | Unit `aal2` & HTTP `REVOKED` checks (`live-booking-flow.test.mjs:314-326`); `DOCUMENT_DOWNLOAD`/`PUBLICATION_MANAGE`/`INVOICE_READ` missing `aal2`; no <=30m idle timeout or 24h invite expiry HTTP test. |
| **NFR-011** | Tenant & branch isolation | `PARTIAL` | Unit RBAC + `profiles` RLS (`live-db-concurrency-rls.test.ts:98-119`) + partial HTTP 403s (`live-booking-flow.test.mjs`); full route matrix & RLS on booking/document/finance tables not tested. |
| **NFR-012** | Private document protection (0 public access, 5m URLs) | `PARTIAL` | Unit magic-bytes/opaque key (`milestone2-security.test.ts:200-215`); no live Storage bucket isolation or 5-min signed URL expiry test. |
| **NFR-013** | Transport (`TLS >= 1.2`) & secret management | `NOT_TESTED` | No automated secret scan or TLS configuration check in `tests/`. |
| **NFR-014** | Privacy in telemetry (zero PII/OTP/tokens in logs) | `NOT_TESTED` | No automated log/trace PII redaction test in `tests/`. |
| **NFR-015** | Retention & privacy ops (24h temp-upload purge) | `NOT_TESTED` | `privacy_requests` table/endpoint exist, but no automated 24h purge worker job or retention test exists. |
| **NFR-016** | Accessibility (`WCAG 2.2 Level AA`) | `MISSING` | No automated axe-core, keyboard-navigation, or contrast test suite in `tests/`. |
| **NFR-017** | Responsive compatibility (`320`–`1440 px`) | `MISSING` | No automated multi-viewport Playwright/browser test in `tests/`. |
| **NFR-018** | Usability (`>= 8` participants, `>= 80%` completion) | `MISSING` | No usability study evidence in repo. |
| **NFR-019** | Localization (`Should`: EN/HI, INR, timezone) | `PARTIAL` | Unit `hi-IN` notification template (`milestone6-comm-trust.test.ts:58-66`) & INR/timezone (`smoke.test.ts`); no web UI Hindi translation or dual-locale test. |
| **NFR-020** | Discoverability (metadata, canonicals, sitemap, `noindex`) | `PARTIAL` | `milestone9-qa-security.test.ts:22-34` verifies `index: false` on 4 private layouts; canonicals, structured data, and public sitemap URLs untested. |
| **NFR-021** | Maintainability & modularity (0 cycles, contracts) | `PARTIAL` | Contract/validator unit suites (`smoke`, `milestone2`–`8`) & static controller checks (`milestone9`); no circular-dependency graph check in CI/`tests/`. |
| **NFR-022** | Safe deployment (version tag, `<= 30m` rollback) | `NOT_TESTED` | Forward migrations run in `live-db`; no expand/contract compatibility or rollback drill tested. |
| **NFR-023** | Observability & ops (correlation IDs, `AL-01`..`AL-08`) | `PARTIAL` | `unified-web.test.mjs:38` checks `x-correlation-id` on `/v1/health`; no end-to-end correlation tracing or `AL-01`–`AL-08` alert routing tests. |
| **NFR-024** | Capacity & load stability (`W1` 60-min sustained) | `MISSING` | No W1 load test harness or results in repo. |

### 6.2 UAT Scenarios (`UAT-01` to `UAT-26`)

| UAT ID | Scope | Scenario Summary | Automated Coverage in `tests/` | Exact Test File / Gap |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-01** | MVP | Selected destination overrides GPS | `NONE` | Not tested in `tests/`. |
| **UAT-02** | MVP | Denied geolocation does not block booking | `NONE` | Not tested in `tests/`. |
| **UAT-03** | MVP | Last category inventory under concurrency | `Integration + HTTP/E2E` | `live-db-concurrency-rls.test.ts:143-225`, `live-booking-flow.test.mjs:247-267` (unexecuted locally without DB). |
| **UAT-04** | MVP | Safe retry after lost response | `Unit + HTTP/E2E (Partial)` | `milestone4-booking.test.ts:70-74`, `live-booking-flow.test.mjs:225-231,352-358`. Missing HTTP different-payload `409` test. |
| **UAT-05** | MVP | Provider cannot access another tenant / branch | `Unit + HTTP/E2E (Partial)` | `milestone2-security.test.ts:97-132`, `live-booking-flow.test.mjs:269-306`. Missing Provider A substituting Provider B booking/doc IDs over HTTP. |
| **UAT-06** | MVP | Cancellation races with provider acceptance | `NONE` | Not tested in `tests/`. |
| **UAT-07** | MVP | Expired request cannot be revived | `NONE` | `expiry-job.ts` is not covered by any test in `tests/`. |
| **UAT-08** | MVP | Request status remains honest | `Unit + HTTP/E2E (Partial)` | `milestone6-comm-trust.test.ts:36-47`, `live-booking-flow.test.mjs:231`. UI screens untested. |
| **UAT-09** | MVP | Salon buffer & closure exclude false availability | `Unit + HTTP/E2E (Partial)` | `milestone3-catalogue.test.ts:137-156`, `live-booking-flow.test.mjs:266,380-395`. Search exclusion & flagging bookings on closure untested. |
| **UAT-10** | MVP | Failed reschedule preserves original booking | `HTTP/E2E` | `live-booking-flow.test.mjs:380-415` (salon `BREAK` 409, hotel stock 409). |
| **UAT-11** | MVP | Notification outage cannot corrupt booking | `Unit + HTTP/E2E (Partial)` | `milestone4-booking.test.ts:77-79`, `milestone6-comm-trust.test.ts:71-93`, `live-booking-flow.test.mjs:423-440`. Outage/retry replay untested. |
| **UAT-12** | MVP | Unapproved listing stays private | `Unit only` | `milestone3-catalogue.test.ts:158-176`, `milestone2-security.test.ts:36`. No DB/HTTP test. |
| **UAT-13** | MVP | Two commercial models do not double-charge | `Unit only` | `milestone7-commercial-billing.test.ts:66-83,244`. No DB/HTTP test. |
| **UAT-14** | MVP | Commission amount & snapshot reproducible | `Unit only` | `milestone7-commercial-billing.test.ts:20-23,37-64`. No DB/HTTP test. |
| **UAT-15** | MVP | No-show does not become completed revenue | `Unit only` | `milestone5-lifecycle.test.ts:141-171`, `milestone7-commercial-billing.test.ts:114-126`. No DB/HTTP test. |
| **UAT-16** | MVP | Only eligible customer can review | `NONE` | Only SQL regex in `milestone6-comm-trust.test.ts:29-30`. |
| **UAT-17** | MVP | Revoked staff & suspended provider lose access | `Unit + HTTP/E2E (Partial)` | `milestone2-security.test.ts:191-198`, `live-booking-flow.test.mjs:314-318`. Suspended provider blocking new booking untested. |
| **UAT-18** | MVP | Price/policy changes require informed review | `NONE` | Not tested in `tests/`. |
| **UAT-19** | MVP | Refund/adjustment preserves ledger | `Unit only` | `milestone7-commercial-billing.test.ts:148-157,208-209,243`. No DB/HTTP test. |
| **UAT-20** | Phase 2 | Online-payment webhook ordering & late success | `DEFERRED` | Phase 2 (`FR-069`); not applicable to MVP. |
| **UAT-21** | MVP | Hotel all-night allocation is atomic | `Integration + HTTP/E2E` | `live-db-concurrency-rls.test.ts:123-173`, `live-booking-flow.test.mjs:137-160,247-260`. |
| **UAT-22** | MVP | Hotel dates, occupancy & stay quote | `Unit + HTTP/E2E (Partial)` | `milestone3-catalogue.test.ts:42-91`, `live-booking-flow.test.mjs:137-160,211-231`. Negative HTTP cases untested. |
| **UAT-23** | MVP | Hotel amendment & cancellation conserve stock | `Unit + HTTP/E2E (Partial)` | `milestone5-lifecycle.test.ts:29-79`, `live-booking-flow.test.mjs:347-358,403-415`. Confirmed-booking double-cancel & repriced hotel amendment untested in DB/HTTP. |
| **UAT-24** | MVP | Restaurant party must fit single table | `Unit only` | `milestone3-catalogue.test.ts:94-122`. No DB/HTTP test. |
| **UAT-25** | MVP | Restaurant walk-in and acceptance conflict | `Integration (Partial)` | `live-db-concurrency-rls.test.ts:176-225` races walk-ins, not booking `/accept` vs `/blocks`. |
| **UAT-26** | MVP | Restaurant turnover, amendment & grace policy | `Unit + HTTP/E2E (Partial)` | `milestone5-lifecycle.test.ts:141-151`, `live-booking-flow.test.mjs:266,416-420`. Boundary adjacency & no-show grace untested in DB/HTTP. |

---

## 7. Prioritized Action Plan to Reach 100% SRS v1.1 MVP Compliance

### P0 — Critical Launch Blockers
1. **Provision Live PostgreSQL + PostGIS & Run Full DB/E2E Suites (`NFR-007`, `NFR-011`, `UAT-03`, `UAT-21`–`UAT-26`):**
   - Configure `.env` (`DATABASE_URL`, `MIGRATION_DATABASE_URL`, `TEST_DATABASE_URL`), execute `npm run db:migrate`, `npm run test:live-db`, and `npm run test:booking-flow`.
2. **Fix Security, MFA & RBAC Gaps (`FR-003`, `FR-004`, `FR-005`, `FR-011`, `FR-047`):**
   - `apps/api/src/auth/permissions.ts`: Add `DOCUMENT_DOWNLOAD`, `PUBLICATION_MANAGE`, and `INVOICE_READ` (platform role scope) to `PRIVILEGED_PLATFORM_ACTIONS` (`aal2` MFA).
   - `apps/api/src/routes/reviews.controller.ts`: Pass `branchId: row.branch_id` in `appealReview` (`L315`).
   - `apps/api/src/routes/provider.controller.ts`: Call `assertStaffEntitlementAvailable` in `createInvitation`; add `expectedVersion` & re-review trigger on verification-sensitive `PATCH /v1/providers/:providerId` edits (`FR-013`).
   - `apps/api/src/routes/analytics-privacy.controller.ts`: Add `ParseUUIDPipe` to `providerId` in `toggleSavedProvider`.
3. **Add Missing `422`/`429` Error Contract & Missing Branch Update Route (`FR-008`, SRS §11.2–11.3):**
   - `apps/api/src/http.ts` & controllers: Map field/policy validation failures to `422 UnprocessableEntityException` and add global/endpoint rate limiting (`429 TooManyRequestsException`).
   - `apps/api/src/routes/provider.controller.ts`: Implement `PATCH /v1/providers/:providerId/branches/:branchId` (`BRANCH_UPDATE`).
4. **Add Typed Detail Tables & Align Inventory/Policy Guards (`FR-024`, `FR-027`, `FR-070`, `FR-071`, SRS §10.3):**
   - `database/migrations/0029_typed_booking_details.sql`: Add `hotel_stay_details` and `restaurant_booking_details` with composite scoped FKs and `CHECK (check_out_date > check_in_date)`.
   - `apps/api/src/booking/booking-engine.service.ts`: Remove `DEFAULT_STAFFED_POLICY` silent fallback for `SALON_APPOINTMENT` (`L256-263`) when branch policy is missing; add `this.audit.record(...)` on booking decisions.
   - `apps/api/src/booking/availability.service.ts`: Filter `RESTAURANT_TABLE` and `SALON_APPOINTMENT` candidates by requested `date`, `resource_reservations`, and `calendar_rules`.
5. **Configure Live External Auth, Storage & Notification Adapters (`FR-001`, `FR-042`–`FR-044`):**
   - `apps/api/src/notifications/channel-adapter.ts` & `apps/worker/src/tick.ts`: Implement live SMS/email/WhatsApp adapter behind `NotificationChannelAdapter` and add a worker job consuming `bookkaro.notification_deliveries`.
   - Configure live Supabase Auth (phone OTP + MFA) and private/public Storage buckets.

### P1 — Core MVP Gaps
1. **Build Live Provider Portal UI (`apps/web/src/components/LiveWorkspace.tsx` & new `/provider/*` components):**
   - Wire live `/v1` UIs for Hotel room types/rates/nightly stock (`PUT .../hotel/stock`), Restaurant tables/sessions, Salon services/staff/calendars, Manual blocks (`POST .../blocks`), Offerings/Readiness, Team invitations/revocation, Statements/disputes, and Support tickets.
2. **Build Live Admin Console UI (`apps/web/src/components/LiveWorkspace.tsx` & new `/admin/*` components):**
   - Wire live `/v1` UIs for CRM leads/onboarding, Verification document review (`aal2`), Categories/Cities/Policies, Booking oversight/aging queues, Support/dispute resolution, Finance billing/reconciliation/issuer config, Content management, and Audit log viewer.
3. **Complete Customer PWA Flows & Form Parity (`apps/web/src/components/` & `apps/web/src/app/`):**
   - `apps/web/src/components/LiveBookingForm.tsx`: Add `seatingPreference` (`RESTAURANT_TABLE`) and `staffPreference` (`SALON_APPOINTMENT`) inputs.
   - `apps/web/src/components/BookingList.tsx`: Wire Cancel/Reschedule/Review submission/Support ticket UIs to `/v1/bookings/:id/*`, `/reviews`, and `/tickets`.
   - `apps/web/src/app/`: Add Customer Profile/Privacy/Consent/Export/Deletion routes and Footer links (`About`, `Contact`, `Privacy`, `Terms`) in `SiteFooter.tsx`.
4. **Automate Privacy Purge, Monthly Billing & Outbox Completeness (`FR-006`, `FR-041`, `FR-060`, `FR-066`, `NFR-015`):**
   - `apps/worker/src/`: Add 24-hour expired temporary-upload purge job and scheduled monthly subscription billing job; emit `outbox_events` for `recordFulfilmentEvent`/`submitFinalBill`/`customerBillDecision` in `lifecycle.service.ts`.
   - Populate `billing_issuer_configs` with approved legal/tax configuration.
5. **Align Design Tokens & SEO Signals (`FR-079`, SRS §12.4):**
   - `packages/ui/src/tokens.css`: Reconcile hexes with SRS §12.4 (`#F5F3EC` canvas, `#FFFEFA` surface, `#28523D` primary, `#232923` text, `#94632C` accent) and ensure `min-height: 44px` on `.bk-live-form` inputs/selects.
   - `apps/web/src/app/sitemap.ts` & public pages: Add canonical URLs, JSON-LD structured data, and published branch URLs.

### P2 — Should & Pre-Launch QA
1. **Hindi Localization (`FR-078`, `NFR-019`):** Add locale state/switcher and reviewed Hindi translations across `apps/web/src/` and `packages/ui/src/`.
2. **Saved Providers UI (`FR-022`):** Add `GET /v1/me/saved-providers` in `analytics-privacy.controller.ts` and Saved button/page in `apps/web/`.
3. **Close UAT & NFR Automation Gaps:**
   - Add automated DB/HTTP tests for `UAT-01`, `UAT-02`, `UAT-04` (different-payload 409), `UAT-05` (cross-provider ID substitution), `UAT-06` (cancel vs accept race), `UAT-07` (`expiry-job.ts`), `UAT-12`–`UAT-16`, `UAT-18`, `UAT-19`, `UAT-23`–`UAT-26`.
   - Execute `W1` load tests (`NFR-001`–`NFR-003`, `NFR-024`), PITR restore drill (`NFR-006`), OWASP ASVS/secret scan (`NFR-009`, `NFR-013`), and WCAG 2.2 AA / multi-viewport browser checks (`NFR-016`, `NFR-017`).

### Deferred (Do Not Build Now — Phase 2/3)
- `FR-069` / `UAT-20`: Online customer payments, gateway webhooks, time-limited holds, and refunds.
- `FR-072`: Healthcare appointments.
- `FR-073`: Cab/taxi workflows.
- `FR-074`: Event/banquet quotations.
- `FR-075`: Home services.
- `FR-076`: Travel/tourism packages.
- `FR-077`: Optional Hindi/English AI & voice assistant.
- `FR-080`: Vehicle care (`BAY` reservations).
