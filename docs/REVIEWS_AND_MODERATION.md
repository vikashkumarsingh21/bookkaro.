# BOOKKARO Verified Reviews & Moderation (Milestone 6)

- **Eligibility (`POST /v1/bookings/:bookingId/reviews`)**: Only the owning customer of a `COMPLETED` booking may submit one review (`UNIQUE (booking_id)`), validated to 1–5 integer rating and HTML-escaped plain text.
- **Provider Replies (`POST /v1/reviews/:reviewId/reply`)**: Scoped provider owner/branch manager replies using `expectedReplyVersion`; cannot alter customer rating or text.
- **Moderation & Appeals (`FR-047` `Should`)**:
  - `POST /v1/reviews/:reviewId/report`: Logs report without hiding content.
  - `POST /v1/reviews/:reviewId/moderate`: Requires `REVIEW_MODERATE` (`VERIFICATION_ADMIN`/`SUPER_ADMIN` with `aal2` MFA), `expectedVersion`, and `reason`; records append-only `review_moderation_events`.
  - `POST /v1/reviews/:reviewId/appeal`: Records appeal in `review_moderation_events`.
- **Public Aggregates (`GET /v1/public/providers/:providerId/reviews`)**: Queries `bookkaro_public.published_reviews` (only `PUBLISHED` reviews of `PUBLISHED` providers) and returns `No reviews yet` when empty.
