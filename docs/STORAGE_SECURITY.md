# BOOKKARO Private Storage & Upload Security (Milestone 2)

## Bucket Separation
- `public-media`: Approved public listing photos only (max 5 MiB: `image/jpeg`, `image/png`, `image/webp`).
- `private-evidence`: Private provider verification documents (max 10 MiB: `application/pdf`, `image/jpeg`, `image/png`), `public = false`.

## Upload & Access Controls
1. **Upload Intent (`POST /v1/providers/:providerId/documents/upload-intent`)**: Enforces `PROVIDER_OWNER` scope, validates MIME and size (`<= 10 MiB`), generates an opaque server-scoped object key `private/<providerId>/<uuid>.<ext>`, and inserts `PENDING_UPLOAD`.
2. **Signature Validation (`POST /v1/providers/:providerId/documents/:docId/complete`)**: Verifies magic-byte file headers (`%PDF-`, `FF D8 FF`, `89 50 4E 47 0D 0A 1A 0A`) via `verifyMagicBytes()`. Mismatches quarantine the record.
3. **Authorized Download (`GET /v1/providers/:providerId/documents/:docId/download`)**: Requires `PROVIDER_OWNER` (own provider) or `VERIFICATION_ADMIN`/`SUPER_ADMIN` with `aal2` MFA, generates a short-lived (300s) signed URL, and records `PRIVATE_DOCUMENT_ACCESSED` in `bookkaro.audit_events`.
4. **Known Limitation**: Signed download URLs remain valid until their 300-second expiry; malware/antivirus scanning requires an external scanner integration in staging/production.
