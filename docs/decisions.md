# BOOKKARO Decisions & Assumptions Register

This document distinguishes **confirmed SRS requirements**, **proposed engineering/planning defaults**, and **unresolved business decisions** (`D-01` to `D-12`). Source pricing examples (e.g., INR 0/499/999 plans, 8% commission, INR 1,500 base) are illustrative only and are **not** approved production rates.

---

## 1. Architecture Decisions (ADR)

| ID | Decision | Baseline & Tradeoff | Status |
| :--- | :--- | :--- | :--- |
| ADR-01 | Modular monolith | One NestJS domain API (`/v1`) + worker from the same codebase; avoids distributed booking transactions. | Adopted |
| ADR-02 | Supabase + explicit API | Retain Supabase Auth/Storage/PostgreSQL+PostGIS; keep all domain writes behind NestJS `/v1`. | Adopted |
| ADR-03 | Single write authority | Browser never writes booking, reservation, or financial tables directly. | Confirmed rule |
| ADR-04 | Relational store | PostgreSQL (`timestamptz`, `bigint` paise, `NUMERIC` rates, `btree_gist` exclusion); validated JSONB for category forms. | Adopted |
| ADR-05 | Search first version | PostGIS `ST_DWithin` (SRID 4326) + PostgreSQL indexed search before adding a separate search engine. | Adopted |
| ADR-06 | Event delivery | Transactional PostgreSQL `outbox_events` + idempotent consumers (`notification_deliveries`, `financial_line_entries`). | Adopted |
| ADR-07 | Customer payments | Direct to provider (`PAY_AT_PROVIDER`) in pilot; gateway orders/holds/refunds deferred to Phase 2. | Proposed pilot baseline |
| ADR-08 | Category strategies | Shared booking lifecycle calling category policy/inventory adapters; salon/spa & vehicle care use capacity-one units. | Adopted |
| ADR-09 | Visual palette override | User-directed warm neutral + forest green palette (`#F5F3EC`, `#FFFEFA`, `#28523D`) overrides SRS Section 12.4 blue/navy (`#1D4ED8`, `#0F172A`). | Approved override |
| ADR-10 | Package manager | `npm` workspaces with `package-lock.json` (Node 22.17.1, npm 11.19.0 available locally; `pnpm` not installed). | Adopted for workspace |

---

## 2. Planning Defaults (`A-01` to `A-08`)

| ID | Baseline | Status |
| :--- | :--- | :--- |
| A-01 | Initial city: Patna, Bihar. | Source-backed planning baseline; launch subject to operational readiness. |
| A-02 | Pilot categories: salon/spa and vehicle care. | Proposed development assumption; confirm commercial demand before freeze. |
| A-03 | Customer payment: direct to provider in pilot. | Proposed phasing; provider billing/invoicing remains a separate domain. |
| A-04 | Currency `INR` (integer paise); UTC storage; `Asia/Kolkata` branch timezone. | Proposed implementation baseline for India. |
| A-05 | One active provider commercial agreement per effective period (subscription OR commission). | Source-backed model; exact rates, bases, and limits unresolved. |
| A-06 | Responsive web first; customer core flow prepared for English/Hindi. | Web/PWA source-backed; bilingual whole-flow coverage is `Should` (`FR-078`). |
| A-07 | Three engineering contributors + shared UX/QA/DevOps; indicative 16-week pilot. | Planning assumption, not a contracted date or cost estimate. |
| A-08 | Public browsing without login; verified customer phone before submitting a request. | Phone OTP proposed; requires messaging configuration. |

---

## 3. Unresolved Business Decisions (`D-01` to `D-12` from SRS Section 16.1)

These decisions must be frozen by the accountable role before coding the corresponding production module:

| ID | Decision | Working Baseline | Accountable Role |
| :--- | :--- | :--- | :--- |
| D-01 | Pilot category & onboarding target | Patna; salon/spa + vehicle care proposed | Product owner, partner ops |
| D-02 | Authentication & language | Customer phone OTP; privileged MFA; English core + Hindi `Should` | Product, engineering |
| D-03 | Booking response & expiry | `BR-02` (60 min lead), `BR-03` (30 staffed response min); no pending capacity hold | Operations, product |
| D-04 | Cancellation, reschedule, no-show | No platform cancellation fee in offline pilot; 15 min no-show grace + challenge | Product, legal, operations |
| D-05 | Commercial agreement | Subscription OR completed-booking commission; rates/base/tax/rounding/dispute unapproved | Business, finance |
| D-06 | Completion evidence | Booking code or customer acknowledgement with audited exception handling | Operations, finance |
| D-07 | Online customer payments | Defer to Phase 2; determine collection/payout/refund model with approved partner | Finance, product |
| D-08 | Verification & retention | Category-specific minimum document evidence; approved retention/deletion schedule | Trust, privacy reviewer |
| D-09 | Backend authority & deployment | NestJS + Supabase services (`apps/api`, `apps/worker`, `apps/web`) | Engineering lead |
| D-10 | Quality & operating budgets | Agree W1 synthetic load profile, SLO (99.5%), RPO (<=15m), RTO (<=4h) & paid infra | Engineering, operations |
| D-11 | Team, dates & support | 16-week indicative plan; confirm staffing and dependency lead times | Delivery owner |
| D-12 | Brand & ownership | Confirm BOOKKARO name/domain clearance, legal operator, accounts & maintenance | Business owner |

---

## 4. Confirmed Non-Negotiable Domain Rules

- `REQUESTED` holds no capacity in the pilot; `CONFIRMED` requires atomic acceptance + `resource_reservations` insert.
- `ACCEPTED` is a `booking_events` history entry committed with `CONFIRMED`, not a standalone customer state.
- `policy_versions` and `provider_agreements` must exist before booking creation so requests snapshot immutable versions.
- No production rate, tax rule, cancellation fee, or launch guarantee is invented or hard-coded.
