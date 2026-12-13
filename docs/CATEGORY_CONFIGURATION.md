# BOOKKARO Three-Category Configuration (Milestone 3)

## 1. Hotels (`HOTEL_STAY`)
- **Tables**: `bookkaro.hotel_room_types`, `bookkaro.hotel_rate_plan_versions`, `bookkaro.hotel_nightly_inventory`.
- **Rules**: Local `DATE` (`stay_date`) without UTC midnight conversion; published rate plans are immutable (`trg_immutable_published_rate`); stock edits accept `totalUnits` + `expectedVersions` only (never `allocated_units`), lock rows in `stay_date ASC` order, reject `total_units < allocated_units`, and roll back atomically on any date failure.

## 2. Restaurants (`RESTAURANT_TABLE`)
- **Tables**: `bookkaro.restaurant_tables`, `bookkaro.restaurant_session_rules`, `bookkaro.restaurant_session_table_eligibility`.
- **Rules**: Positive `seating_capacity`, positive `duration_minutes`, nonnegative `turnover_minutes`, `min_party_size <= max_party_size`, explicit `crosses_midnight`, and branch-scoped physical table eligibility. One party fits one physical table (no seat pooling).

## 3. Salon & Spa (`SALON_APPOINTMENT`)
- **Tables**: `bookkaro.services`, `bookkaro.capacity_units` (`kind = 'STAFF'`), `bookkaro.service_unit_eligibility`, `bookkaro.calendar_rules`.
- **Rules**: Positive `duration_minutes`, nonnegative `buffer_before_minutes` / `buffer_after_minutes`, explicit staff eligibility, and distinct calendar rule kinds (`WEEKLY_SHIFT`, `BREAK`, `DATE_EXCEPTION`, `CLOSURE`, `STAFF_LEAVE`).
