# Provider Offboarding & Closure (Milestone 8)

- **Distinct Restriction States**: Trust suspension, commercial overdue restriction, individual membership revocation, and provider offboarding/closure (`provider_offboarding_cases`) remain separate.
- **Start Offboarding**: `initiateOffboarding` blocks new requests via provider status under lock and snapshots unresolved obligations (`activeBookings`, `openTickets`, `openExceptions`, `openDisputes`).
- **Finalize Closure**: `finalizeOffboarding` rechecks current obligations under lock and blocks closure unless all obligations are resolved through their owning workflows or explicit `retainedObligationAuthority` is recorded. Closing a provider never cascade-deletes shared user accounts or unrelated memberships.
