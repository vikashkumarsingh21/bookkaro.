# BOOKKARO Support Audiences & Trust Controls (Milestone 6)

- **Audience-Scoped Support Messages (`bookkaro.support_ticket_messages`)**:
  - `CUSTOMER_AND_SUPPORT`: Visible to owning customer & support.
  - `PROVIDER_AND_SUPPORT`: Visible to scoped provider & support.
  - `SHARED_ALL_PARTIES`: Visible to customer, provider & support.
  - `INTERNAL_SUPPORT_ONLY`: Visible only to `SUPPORT_AGENT`/`VERIFICATION_ADMIN`/`SUPER_ADMIN` (`aal2` MFA). Enforced in both `TicketsService` and `ticket_messages_audience_rls`.
- **Trust Suspension & Reinstatement (`apps/api/src/routes/trust.controller.ts`)**:
  - `POST /v1/providers/:providerId/suspend`: Requires `TRUST_SUSPEND_REINSTATE` (`VERIFICATION_ADMIN`/`SUPER_ADMIN` with `aal2` MFA), `expectedVersion`, `Idempotency-Key`, and `reason`. Stops new listings/requests while **preserving existing confirmed bookings and allocations**.
  - `POST /v1/providers/:providerId/reinstate`: Transitions `SUSPENDED -> APPROVED` (never directly to `PUBLISHED`) so readiness/publication gates must pass explicitly.
  - Full account closure (`FR-058`) and finance adjustments remain deferred to the commercial/ops milestone.
