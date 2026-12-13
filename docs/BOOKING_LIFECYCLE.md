# BOOKKARO Booking Lifecycle (Milestone 5)

## Canonical State Transitions
- `REQUESTED -> CONFIRMED | DECLINED | EXPIRED | CANCELLED`
- `CONFIRMED -> COMPLETED | CANCELLED | NO_SHOW`
- **Rescheduling**: Keeps `state = CONFIRMED`, updates `current_amendment_id`, increments `version`, and appends a `RESCHEDULED` entry to `bookkaro.booking_events`.
- **Disputes & Challenges**: Linked via `bookkaro.support_tickets` (`COMPLETION_DISPUTED`, `NO_SHOW_CHALLENGED`, `FINAL_BILL_DISPUTED`, etc.); never replaces the booking's lifecycle state.

## Cancellation & Terminal-Idempotency Exception
- `REQUESTED` cancellation transitions to `CANCELLED` with zero inventory release.
- `CONFIRMED` cancellation releases the **current** active allocation set once (after any applied amendment), never touching manual blocks or other bookings. In-progress hotel stays (past check-in with `HOTEL_ARRIVAL` recorded) are blocked from blanket cancellation (`POLICY_DISALLOWS_ACTION`).
- **Terminal-Idempotency Exception**: An already-`CANCELLED` booking returns its existing cancellation result after authentication, authorization, and idempotency-key validation—even with a stale `expectedVersion` or fresh key—without incrementing version or releasing inventory again.
