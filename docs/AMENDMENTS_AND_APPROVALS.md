# BOOKKARO Amendments & Approvals (Milestone 5)

- **Proposal States (`bookkaro.booking_amendments`)**: `PENDING_APPROVAL`, `READY_TO_APPLY`, `APPLIED`, `REJECTED`, `WITHDRAWN`, `EXPIRED`, `STALE`.
- **Zero-Hold Proposals**: Creating or approving a proposal holds zero new inventory and leaves the original `CONFIRMED` booking and allocations intact.
- **Approval Binding**: Each actor (`CUSTOMER` vs scoped `PROVIDER_OWNER`/`BRANCH_MANAGER`) can record only their own approval bound to `(expectedAmendmentVersion, quoteHash, baseBookingVersion, expiresAt)`.
- **Atomic Replacement (`POST /v1/bookings/:id/reschedule`)**:
  - **Hotels**: Locks the union of old and replacement `(room_type_id, stay_date)` buckets in canonical `stay_date ASC` order, computes `delta = replacement - current` (crediting own overlapping nights), validates `0 <= next_allocated <= total_units`, and rolls back on any failure.
  - **Restaurants & Salon**: Atomically `UPDATE`s the existing active `bookkaro.resource_reservations` row so `EXCLUDE USING gist` arbitrates conflicts while preserving the original interval on rollback.
