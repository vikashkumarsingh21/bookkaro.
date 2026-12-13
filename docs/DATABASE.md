# BOOKKARO Database Foundation (Milestone 3)

Ordered PostgreSQL + PostGIS migrations live in `database/migrations/` (`0001`–`0007` Milestone 2; `0008`–`0011` Milestone 3).

- `0008_catalogue_shared_and_policies.sql`: `services`, `capacity_units`, `service_unit_eligibility`, `calendar_rules`, `verification_cases`.
- `0009_hotel_catalogue_and_inventory.sql`: `hotel_room_types`, `hotel_rate_plan_versions` (immutable when published), `hotel_nightly_inventory` (local `DATE`, `allocated_units <= total_units`).
- `0010_restaurant_and_salon_catalogue.sql`: `restaurant_tables`, `restaurant_session_rules`, `restaurant_session_table_eligibility`.
- `0011_milestone3_rls_and_projections.sql`: RLS policies on all catalogue tables and `bookkaro_public.published_branches` projection.
