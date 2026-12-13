# BOOKKARO Public Discovery & Read-Only Pricing (Milestone 3)

- **Public Search (`GET /v1/search/providers`)**: Queries `bookkaro_public.published_branches` (only `PUBLISHED` providers and `ACTIVE` branches), applies PostGIS `ST_DWithin` in metres (`5 km` default, `10/25/50 km` presets, `1–100 km` custom range), and uses deterministic tie-breaking (`distance_meters ASC NULLS LAST, provider_id ASC, branch_id ASC`).
- **Location Integrity**: Selected destination stays authoritative even if device GPS differs; GPS is never requested automatically.
- **Pricing Preview (`POST /v1/providers/:providerId/branches/:branchId/hotel/pricing-preview`)**: Computes read-only stay totals across `[checkInDate, checkOutDate)` using exact integer paise; returns `INCOMPLETE_CONFIGURATION` when published rates, tax disclosures, or policies are missing.
- **Honest Presentation**: Reviews show `No reviews yet` when empty; `FR-018`/`FR-024` live availability filtering remains partial until Milestone 4.
