# Commercial Plans & Provider Agreements (Milestone 7)

- **Modes**: `SUBSCRIPTION` or `COMMISSION` (no unapproved hybrid). Explicit zero/trial plans require `isExplicitZeroTrial = true` and defined terms.
- **Immutability**: `commercial_plan_versions` rows are locked once `PUBLISHED` (`trg_immutable_published_plan`).
- **Acceptance & Activation**: Requires `PROVIDER_PORTAL` acceptance by `PROVIDER_OWNER` or `OFFLINE_SIGNED_DOCUMENT` evidence (`acceptanceEvidenceRef`, `termsVersion`). Overlapping `ACTIVE` ranges are prevented via PostgreSQL `EXCLUDE USING gist` and provider row locking.
- **Mode-Change Preservation**: Every booking snapshots its request-time agreement (`selectAgreementForRequest`). Completed bookings are billed strictly under their request-time mode, never the provider's later mode.
