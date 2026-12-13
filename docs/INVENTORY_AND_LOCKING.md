# BOOKKARO Inventory & Locking Protocol (Milestone 4)

## Category Inventory Models
- **Hotels (`HOTEL_STAY`)**: `hotel_nightly_inventory` buckets per `(room_type_id, stay_date)` in local calendar `DATE` `[checkInDate, checkOutDate)` + `hotel_nightly_allocations` (allows multiple nightly rows per booking; `allocated_units <= total_units`).
- **Restaurants (`RESTAURANT_TABLE`)**: `resource_reservations` using finite half-open `[start, end + turnover)` `tstzrange` with `EXCLUDE USING gist (capacity_unit_id WITH =, occupied_range WITH &&) WHERE (released_at IS NULL)` and `seat_capacity >= party_size` on a single physical table.
- **Salon & Spa (`SALON_APPOINTMENT`)**: `resource_reservations` using `[start - prep, end + cleanup)` `tstzrange` on eligible `STAFF` `capacity_units`.

## Common Locking Protocol
1. Acquire branch-scoped advisory transaction lock (`pg_advisory_xact_lock(hashtext(branchId))`) across booking acceptance, manual blocks, and catalogue/calendar edits.
2. Lock `bookings` row `FOR UPDATE` and re-check fresh database `now()` after lock waits.
3. For Hotels: lock all `hotel_nightly_inventory` rows in canonical `stay_date ASC` order `FOR UPDATE`.
4. For Restaurants/Salon: use `SAVEPOINT sp_alloc` per eligible table/staff candidate so an exclusion violation (`23P01`) rolls back only the candidate attempt before trying the next eligible resource.
5. Wrap whole transactions in bounded retry (max 3 attempts) for serialization/deadlock (`40001`/`40P01`), re-checking fresh DB clock on every retry.
