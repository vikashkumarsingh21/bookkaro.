# BOOKKARO API Reference (Milestones 2–6)

- **Notifications**: `GET /v1/notifications`, `GET /v1/notifications/unread-count`, `POST /v1/notifications/:id/read`, `POST /v1/notifications/read-through`, `GET /v1/operations/notification-deliveries`, `POST /v1/operations/notification-deliveries/:id/retry`.
- **Reviews & Moderation**: `GET /v1/public/providers/:providerId/reviews`, `POST /v1/bookings/:bookingId/reviews`, `POST /v1/reviews/:reviewId/reply`, `POST /v1/reviews/:reviewId/report`, `POST /v1/reviews/:reviewId/moderate`, `POST /v1/reviews/:reviewId/appeal`.
- **Support Messages**: `POST /v1/tickets/:ticketId/messages`, `GET /v1/tickets/:ticketId/messages`.
- **Trust**: `POST /v1/providers/:providerId/suspend`, `POST /v1/providers/:providerId/reinstate`.
- *(See earlier sections for Auth, Catalogue, Booking, and Lifecycle `/v1` routes.)*
