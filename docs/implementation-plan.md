# BOOKKARO Phased Implementation Plan

Derived from `BOOKKARO_SRS_v1_0.pdf` (79 FRs, 24 NFRs, 8 UCs, 20 UATs). Milestones are dependency-ordered so foundational schemas, policies, and authorization gates exist before transactional booking and billing.

---

## Phase 1: Pilot / MVP (Patna — Salon/Spa & Vehicle Care)

### Milestone 1: Foundation, Context, Design System & Homepage Preview (CURRENT)
- **Scope**:
  - SRS analysis & complete traceability register (`docs/requirements.csv`).
  - Durable context (`AGENTS.md`, `decisions.md`, `implementation-plan.md`, `design-system.md`, `assets.md`, `project-state.md`).
  - TypeScript monorepo (`apps/web`, `apps/api`, `apps/worker`, `packages/contracts`, `packages/ui`, `database/migrations`, `tests`).
  - Warm neutral + forest green design tokens & accessible UI components.
  - Responsive public homepage preview with isolated demonstration fixtures (`Patna, Bihar`), working search/category filtering, empty state, and service-details disclosure.
- **Boundary**: No live auth/OTP, no database migrations, no fake booking/payment submission.

### Milestone 2: Database Schema, Policy/Agreement Baselines, Identity & RBAC
- **Dependencies**: Freeze `D-02`, `D-08`, `D-09`.
- **Scope**:
  - PostgreSQL + PostGIS (`btree_gist`, `postgis`) migrations for `profiles`, `providers`, `provider_memberships`, `branches`, `policy_versions`, `commercial_plan_versions`, `provider_agreements`, `provider_documents`, `audit_events`, `idempotency_records`.
  - **Prerequisite**: Minimum `policy_versions` and `provider_agreements` models implemented **before** any booking creation so requests can snapshot immutable versions (`FR-030`, `FR-054`).
  - Supabase Auth JWT verification + server-side membership/branch RBAC (`FR-001`..`FR-006`, `NFR-010`, `NFR-011`).
  - Privileged admin MFA enforcement and private document bucket separation (`FR-011`, `NFR-012`).
- **Exit Gate**: Cross-tenant negative tests and role-scope checks pass against real PostgreSQL.

### Milestone 3: Provider Onboarding, Catalogue & Location Discovery
- **Dependencies**: Milestone 2; freeze `D-01`.
- **Scope**:
  - Unified onboarding intake (self-registration + CRM leads) and verification review workflow (`FR-051`, `FR-052`, `FR-007`, `FR-013`).
  - Branch addresses, geocoding, `Asia/Kolkata` timezone, services, duration/buffers, `price_kind`, and versioned category forms (`FR-008`, `FR-009`, `FR-012`, `FR-014`).
  - PostGIS `ST_DWithin` selected-origin search (`5/10/25/50 km` + custom range), filters, deterministic ranking, and SSR metadata/sitemap (`FR-015`..`FR-021`, `FR-079`).
- **Exit Gate**: `UAT-01`, `UAT-02`, `UAT-12` pass; unpublished/suspended providers stay hidden.

### Milestone 4: Scheduling, Capacity & Core Booking Lifecycle
- **Dependencies**: Milestone 2 & 3; freeze `D-03`, `D-04`.
- **Scope**:
  - `capacity_units`, `service_unit_eligibility`, `calendar_rules`, and `resource_reservations` with `EXCLUDE USING gist` overlap constraint (`FR-023`..`FR-026`).
  - Manual/off-platform blocks sharing the same reservation constraint (`FR-026`).
  - Booking state machine (`REQUESTED`, `CONFIRMED`, `DECLINED`, `EXPIRED`, `CANCELLED`, `COMPLETED`, `NO_SHOW`), `Idempotency-Key`, `expectedVersion`, staffed response-window calculation (`BR-03`), and atomic accept/reschedule/cancel (`FR-027`..`FR-036`, `FR-041`).
  - Customer request flow & provider booking queue UI.
- **Exit Gate**: Concurrency stress test (`>=100` parallel accepts on capacity-1), `UAT-03`, `UAT-04`, `UAT-06`, `UAT-07`, `UAT-08`, `UAT-09`, `UAT-10` pass against PostgreSQL.

### Milestone 5: Fulfilment, Outbox Worker, Notifications, Reviews & Support
- **Dependencies**: Milestone 4; freeze `D-06`.
- **Scope**:
  - Completion evidence (`FR-037`), no-show grace & challenge (`FR-038`), scoped history (`FR-039`), and dispute overlay (`FR-040`).
  - Outbox worker (`apps/worker`) for expiry (`FR-036`) and idempotent notifications with bounded retries (`FR-042`..`FR-044`).
  - Verified-booking reviews (`FR-046`) and support ticket workflow (`FR-048`..`FR-050`).
- **Exit Gate**: `UAT-11`, `UAT-15`, `UAT-16`, `UAT-17`, `UAT-18` pass.

### Milestone 6: Provider Billing, Admin Reporting & Pilot Hardening
- **Dependencies**: Milestone 5; freeze `D-05`, `D-10`, `D-11`, `D-12`.
- **Scope**:
  - Subscription invoicing & commission accrual ledger (`FR-059`..`FR-066`) using integer paise and immutable line entries.
  - Role-scoped dashboards (`FR-067`), audit log (`FR-056`), and deactivation workflow (`FR-058`).
  - Pilot `Should` scope evaluation (`FR-022` favourites, `FR-045` localized templates, `FR-047` review moderation, `FR-057` editorial, `FR-068` exports, `FR-078` Hindi core flow).
  - W1 load test (`NFR-001`..`NFR-003`, `NFR-024`), WCAG 2.2 AA audit (`NFR-016`), OWASP ASVS review (`NFR-009`), and backup/restore drill (`NFR-006`).
- **Exit Gate**: `UAT-13`, `UAT-14`, `UAT-19` and all `Must` NFR gates pass.

---

## Phase 2: Online Payments & Reconciliation (Deferred Post-Pilot)
- **Dependencies**: Pilot operational stability + freeze `D-07` + gateway/tax legal sign-off.
- **Scope**: `FR-069` — Gateway order creation, signed webhook verification, idempotent capture/refunds, time-limited inventory holds, late-payment exception/refund path, and payment reconciliation (`UAT-20`).

---

## Phase 3: Category, City & AI Expansion (Deferred Post-Phase 2)
- **Dependencies**: Dedicated category inventory/policy models + `FR-070`..`FR-077` acceptance gates.
- **Scope**:
  - Hotels (`FR-070`, per-night check-in/check-out inventory).
  - Restaurants (`FR-071`, party size & table interval capacity).
  - Healthcare appointments (`FR-072`, strict exclusion of clinical records/diagnosis).
  - Cab/taxi (`FR-073`), Events/banquet (`FR-074`), Home services (`FR-075`), Travel/tourism (`FR-076`).
  - Optional Hindi/English AI & voice assistance (`FR-077`, gated behind explicit confirmation and optional toggle).
