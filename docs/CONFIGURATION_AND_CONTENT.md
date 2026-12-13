# Verification, Publication & Configuration (Milestone 8)

- **Exact-Revision Binding**: `assertExactVerificationRevision` blocks a stale reviewer from approving a newer replacement submission they did not inspect.
- **Document Expiry**: `provider_document_expiry_tasks` deduplicates on `(document_id, expiry_date)` so duplicate expiry runs do not create duplicate operational effects, and superseded document tasks do not invalidate reviewed replacements.
- **Controlled Configuration**: `assertLaunchCategoryOnly` prevents enabling unimplemented strategies (`HOTEL_STAY`, `RESTAURANT_TABLE`, `SALON_APPOINTMENT` only). `supported_locations` uses optimistic versioning (`version`).
- **Editorial Content (`FR-057`)**: `Draft -> Review -> Published` via `bookkaro.editorial_content` and `bookkaro_public.published_content`, using `sanitizeRichTextHtml` and mandatory promotion disclosures.
