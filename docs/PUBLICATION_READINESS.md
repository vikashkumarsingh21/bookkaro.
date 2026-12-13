# BOOKKARO Verification & Publication Readiness (Milestone 3)

- **Verification Cases (`bookkaro.verification_cases`)**: Providers submit via `POST /v1/providers/:providerId/verification/submit`. Reviewers (`VERIFICATION_ADMIN` or `SUPER_ADMIN` with `aal2` MFA) decide via `POST /v1/providers/:providerId/verification/decisions` with `expectedVersion` and a recorded `reason`.
- **Readiness Gate (`GET /v1/providers/:providerId/readiness`, `POST /v1/providers/:providerId/publish`)**: Enforces 9 server-side checks (`supportedLaunchCategory`, `approvedVerification`, `validBranchAddressAndCoords`, `publicIdentityAndContact`, `configuredCategoryOffering`, `categoryInventoryConfigured`, `customerPolicyConfigured`, `commercialSetupComplete`, `notSuspended`).
- **Separation of Concerns**: `catalogueEligible` (browsable public listing) is kept distinct from `bookingEngineOperational: false` (Milestone 4).
