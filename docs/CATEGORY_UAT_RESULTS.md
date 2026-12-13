# BOOKKARO Category & Risk-Focused UAT Results (`UAT-01`–`UAT-26`)

**Environment**: Local unit/contract/static/browser workspace (`http://localhost:3001` for UI; **no live PostgreSQL/Supabase**).

- **`UAT-01` (Selected destination overrides GPS)**: `PASS (Unit/UI Logic)` — `HomeExperience.tsx` & `CategoryDiscoveryClient.tsx` preserve manual destination when GPS is granted/denied.
- **`UAT-02` (Denied geolocation does not block booking)**: `PASS (UI Logic)` — Manual city/locality/PIN search remains active.
- **`UAT-08` (Request status remains honest)**: `PASS (Unit/UI)` — All surfaces display `Requested — awaiting provider confirmation`; `capacityReserved: false`.
- **`UAT-03`–`UAT-07`, `UAT-09`–`UAT-19`, `UAT-21`–`UAT-26` (Live PostgreSQL Concurrency, Replay, Lifecycle, Hotel/Restaurant/Salon E2E, Billing/Adjustments)**: **`IMPLEMENTED_UNVERIFIED / BLOCKED (Live DB NOT RUN)`** — Core services (`booking-engine.service.ts`, `lifecycle.service.ts`, `availability.service.ts`, `billing.service.ts`) and SQL constraints (`0001`–`0025`) pass unit/contract tests (`milestone3`–`milestone8`), but live multi-connection PostgreSQL execution is blocked locally.
- **`UAT-20` (Phase 2 Online-payment webhooks)**: **`DEFERRED`** — `FR-069` is Phase 2 scope.
