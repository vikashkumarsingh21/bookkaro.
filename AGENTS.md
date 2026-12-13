# BOOKKARO — Engineering & Product Context

BOOKKARO is a multi-sided B2B2C local-service discovery and booking marketplace with three workspaces (public/customer web, provider portal, operations/admin console) backed by one shared transactional booking foundation.

- **Initial planning baseline**: Patna, Bihar (`Asia/Kolkata`, `INR` in integer paise).
- **Proposed pilot categories**: Salon/spa and vehicle care (documented planning assumptions, not frozen production commitments).
- **Source of truth**: `BOOKKARO_SRS_v1_0.pdf` (79 FRs: 70 MVP [64 Must, 6 Should], 9 Later; 24 NFRs [23 Must, 1 Should]).

## Architecture & Repository Layout

Modular monolith with one authoritative backend API (`apps/api`, NestJS `/v1`), one outbox worker (`apps/worker`), one frontend (`apps/web`, Next.js App Router + React + TypeScript), and PostgreSQL + PostGIS as the source of truth.

```text
apps/
  web/                # Next.js customer, provider & admin routes
  api/                # NestJS modular domain API (/v1)
  worker/             # Durable PostgreSQL outbox & scheduled expiry worker
packages/
  contracts/          # Shared TypeScript DTOs, state enums, money/time helpers
  ui/                 # Shared CSS design tokens & accessible UI primitives
database/
  migrations/         # PostgreSQL + PostGIS migrations (Milestone 2+)
docs/                 # Traceability, plan, decisions, design system, assets, state
tests/                # Smoke & integration test suites
```

**Single write authority**: The browser never writes directly to booking, reservation, or financial tables. All mutations go through `/v1` in `apps/api`.

## Critical Domain & Security Rules

1. **Booking semantics**: `REQUESTED` is tentative and holds **no capacity** in the pilot. `CONFIRMED` requires committed provider acceptance and secured inventory. `ACCEPTED` is a history event committed atomically with `CONFIRMED`, not a standalone customer-facing reservation state.
2. **Atomic transactions**: Reservation, booking state/version, `booking_events`, and `outbox_events` must commit in one PostgreSQL transaction.
3. **Capacity authority**: Availability displays are advisory; PostgreSQL (`btree_gist` range exclusion on `resource_reservations`) decides allocation. Manual/off-platform blocks use the same table and overlap constraints.
4. **Reschedule safety**: Failed or rejected rescheduling must preserve the original confirmed allocation (atomic `UPDATE` in one transaction).
5. **Idempotency & optimistic locking**: Require `Idempotency-Key` and `expectedVersion` from the first real booking commands.
6. **Request-time snapshots**: Snapshot applicable price, policy version, category form version, branch timezone, and provider commercial agreement at request creation.
7. **Staffed response window**: Preserve the SRS staffed response-window calculation (skipping closed response intervals); never simplify to unconditional `now + 30 minutes`.
8. **Server-side authorization**: Enforce identity, role, provider membership, branch scope, and object ownership on the server. Ordinary service staff do not receive accept/cancel/complete/no-show permissions by default.
9. **Verification & media separation**: Registration is not verification or publication. Keep private verification evidence separate from public listing media.
10. **Money & billing**: Customer payment is direct to the provider in the pilot (`PAY_AT_PROVIDER`). Provider subscription/commission accounting is a separate domain. Use exact integer paise (`bigint` / `amountMinor`) and `NUMERIC` rates; never use floats. Source pricing examples are illustrative only.
11. **Time & location**: Store UTC `timestamptz`, display in branch-local IANA timezone (`Asia/Kolkata`). Preserve user-selected search destination when device GPS differs. Offline PWA must never claim an offline confirmed booking.
12. **Notifications**: Consume committed outbox events; notification failures must never rewrite booking truth.

## Visual Direction (Overrides SRS Section 12.4 Blue/Navy Palette)

- **Palette**: Warm matte neutrals + forest green (`#F5F3EC` canvas, `#FFFEFA` surface, `#28523D` primary/focus, `#1C3D2D` hover, `#232923` text, `#5F685E` secondary text, `#94632C` accent, `#DCDDD3` divider, `#7B8778` input boundary).
- **Status badges**: Always include written text labels (`Requested` amber, `Confirmed` green, `Error` dark red).
- **Prohibitions**: No blue/navy UI accents, no glossy/glass effects, no neon/gradients, no invented ratings/reviews/availability.

## Development Commands

```bash
npm install                  # Install workspace dependencies
npm run typecheck            # Strict TypeScript check across all workspaces
npm run lint                 # ESLint across apps and packages
npm run build                # Build contracts, ui, api, worker, and web
npm run dev:web              # Start Next.js web preview on http://localhost:3000
npm run dev:api              # Start NestJS API foundation on http://localhost:4000
npm run dev:worker           # Start outbox worker foundation
npm run test:smoke           # Run Milestone 1 workspace & contract smoke tests
```

## Detailed Documentation

- [Requirements Register](docs/requirements.csv) — All 79 FRs and 24 NFRs with status and evidence
- [Implementation Plan](docs/implementation-plan.md) — Phased, dependency-ordered delivery plan
- [Decisions & Register](docs/decisions.md) — Architecture decisions, planning defaults & D-01..D-12
- [Design System](docs/design-system.md) — Tokens, typography, components, accessibility
- [Assets Register](docs/assets.md) — Local visual assets, sources, and licences
- [Project State](docs/project-state.md) — Current milestone status, checks, and next steps
