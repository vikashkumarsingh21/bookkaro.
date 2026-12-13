# BOOKKARO Completion, No-Show & Challenges (Milestone 5)

## Category Fulfilment & Completion Gates
- **Hotels**: Requires both `HOTEL_ARRIVAL` and `HOTEL_CHECKOUT` fulfilment events.
- **Restaurants**: Requires both `RESTAURANT_ATTENDANCE` and `RESTAURANT_VISIT_END` fulfilment events.
- **Salon & Spa**: Requires `dbNow >= ends_at` (service end excluding cleanup) and customer acknowledgement, or an approved `exceptionTicketId`.
- **Final Bill Distinction**: Service acknowledgement, changed-amount customer approval (`customer_bill_approved_at`), and provider-reported offline payment (`PROVIDER_REPORTED_NOT_GATEWAY_VERIFIED`) are stored separately.
- **Post-Completion Inventory Protection**: `COMPLETED` bookings do **not** release `resource_reservations` or reset `hotel_nightly_allocations`, protecting restaurant turnover and salon cleanup buffers.

## Policy-Based No-Show & Challenge Cases
- No-show requires `CONFIRMED` state, zero recorded attendance/fulfilment evidence, and `dbNow >= starts_at + configured_grace_minutes` from the snapshotted category policy. No-show never emits a completed-service billing event.
- `bookkaro.support_tickets` + `support_ticket_events` provide booking-linked challenge/exception tracking without overwriting booking lifecycle states or financial records.
