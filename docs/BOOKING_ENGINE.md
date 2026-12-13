# BOOKKARO Booking Engine (Milestone 4)

- **States operated in Milestone 4**: `REQUESTED`, `CONFIRMED`, `DECLINED`, `EXPIRED`.
- **`ACCEPTED` semantics**: `ACCEPTED` is an immutable `booking_events` history entry committed atomically inside the `REQUESTED -> CONFIRMED` transaction—never a standalone customer-facing reservation state.
- **Zero-hold requests**: `POST /v1/bookings` validates customer phone verification, provider readiness, active signed commercial agreement, reviewed policy/form versions, and staffed response deadline (`apps/api/src/booking/deadline.ts`), then writes `REQUESTED` + snapshots + `booking_events` + `outbox_events` + `idempotency_records` with **zero** inventory allocations.
- **Staffed response window**: `calculateStaffedResponseDeadline` advances only through open response intervals in the branch's IANA timezone (`Asia/Kolkata`), skipping closed intervals and closed dates, and rejects requests exceeding `appointmentStart - cutoffMinutesBeforeStart`.
- **Worker (`apps/worker`)**: `expireOverdueRequests` transitions overdue `REQUESTED` bookings to `EXPIRED` in bounded batches (`FOR UPDATE SKIP LOCKED`); `claimAndProcessOutboxBatch` claims pending `outbox_events` with 60s leases, exponential backoff, and `outbox_consumer_dedup` idempotent deduplication.
