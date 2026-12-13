# Database Migrations (Milestone 2+)

No live database schema or migrations are executed in Milestone 1.

## Required PostgreSQL Configuration (Milestone 2+)

- **Engine**: PostgreSQL 16+ (or Supabase managed PostgreSQL)
- **Required Extensions**:
  - `postgis` — `geography(Point, 4326)` and `ST_DWithin` selected-origin radius search
  - `btree_gist` — `EXCLUDE USING gist (capacity_unit_id WITH =, occupied_range WITH &&) WHERE (released_at IS NULL)` on `resource_reservations`
  - `pgcrypto` — `gen_random_uuid()` if not using built-in PostgreSQL 13+ `gen_random_uuid()`

## Integrity Rules

- **Do not** substitute SQLite or in-memory mocks for PostgreSQL transaction-integrity testing (`NFR-007`, `UAT-03`, `UAT-06`, `UAT-10`).
- Minimum `policy_versions` and `provider_agreements` tables must be migrated **before** any booking creation endpoint so requests snapshot immutable versions (`FR-030`, `FR-054`).
- All tenant-owned tables carry `provider_id`; branch-owned tables carry `(provider_id, branch_id)` with composite foreign keys.
