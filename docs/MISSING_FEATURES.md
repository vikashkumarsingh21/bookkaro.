# BOOKKARO Missing, Partial & Blocked Features (SRS v1.1)

This milestone assessment predates the December 13 database and HTTP verification. See the [current release review](PRODUCTION_REVIEW.md) for results and outstanding work.

## 1. Blocked MVP Must Features (External Infra / Config Required)
- **`FR-001` (Phone OTP SMS)**: `apps/web/src/app/login/page.tsx` and `apps/api/src/auth/auth.guard.ts` are implemented, but live SMS OTP delivery requires Supabase Auth + SMS vendor credentials.
- **`FR-042`, `FR-043`, `FR-044` (External Notification Delivery & Retries)**: In-app inbox and `LocalSandboxTransport` work; live SMS/email/WhatsApp vendor adapters are `BLOCKED_BY_CONFIG` (`UnconfiguredChannelAdapter`).
- **`FR-064`, `FR-066` (Live Provider Invoice Issuance & Tax)**: Invoice drafting/freeze and separation of charges are implemented, but live issuance is blocked until `billing_issuer_configs` has an approved legal issuer identity and non-`UNCONFIGURED` tax treatment.

## 2. Partial MVP Must & Should Features
- **`FR-006` / `NFR-015` (Privacy Retention Purge)**: Consent/request tables and endpoints exist (`0025`, `analytics-privacy.controller.ts`), but an automated 24-hour temporary-upload purge cron job in `apps/worker` and full customer UI preference toggles remain partial.
- **`FR-015`, `FR-016`, `FR-017` (Geocoding & Custom Radius)**: Manual city/locality/PIN selection and PostGIS schema exist; live geocoding vendor and custom-radius UI/DB integration tests are partial.
- **`FR-045`, `FR-078`, `NFR-019` (Hindi Localization, Should)**: EN/HI notification templates and Devanagari font fallback exist; full customer/provider UI translation switcher and fluent human translation review remain partial.
- **`FR-022` (Saved Providers, Should)**: Backend `customer_saved_providers` table and `PUT /v1/me/saved-providers/:providerId` exist; frontend Saved button wiring is partial.

## 3. Explicitly Deferred Later-Phase Requirements (8)
- `FR-069` (Phase 2 online payment gateways & refunds), `FR-072` (Healthcare), `FR-073` (Cab/taxi), `FR-074` (Events/banquet), `FR-075` (Home services), `FR-076` (Travel/tourism), `FR-077` (Optional AI), `FR-080` (Vehicle care).
