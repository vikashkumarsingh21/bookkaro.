# BOOKKARO Business Decision Register (`D-01`–`D-15`, SRS Section 16.1)

| ID | Decision | Status | Launch Impact |
| :--- | :--- | :--- | :--- |
| `D-01` | Pilot category (`Hotels`, `Restaurants`, `Salon & Spa`) & Patna baseline | **Confirmed** (C1, 12 Dec 2026) | Non-blocking (onboarding targets remain open) |
| `D-02` | Authentication (Phone OTP, privileged MFA) & EN/HI language | **Proposed / Partial** | **Blocks live OTP** until Supabase SMS configured |
| `D-03` | Booking lead-time & response-window defaults (`BR-02`/`BR-03`) | **Missing owner approval** | Configurable in code; must approve before launch |
| `D-04` | Cancellation, reschedule, no-show grace & challenge rules | **Missing owner approval** | Configurable in `policy_versions`; must approve before launch |
| `D-05` | Commercial agreement rates, bases, tax, rounding & dispute terms | **Missing owner approval** | **Blocks live billing/invoices** (`billing_issuer_configs`) |
| `D-06` | Completion evidence (booking code / customer ack) | **Proposed** | Configurable; requires operations/finance sign-off |
| `D-07` | Online customer payments | **Confirmed Deferred** (Phase 2) | Non-blocking for direct-pay pilot |
| `D-08` | Verification document checklist & retention schedule | **Missing owner approval** | Blocks live verification policy & `NFR-015` purge |
| `D-09` | Backend authority (NestJS `/v1` + Supabase) | **Confirmed** | Implemented |
| `D-10` | Quality, W1 load profile & SLO/RPO/RTO budgets | **Missing owner approval** | **Blocks staging/W1/DR sign-off** |
| `D-11` | Team staffing, dates & support SLA | **Missing owner approval** | Delivery planning |
| `D-12` | BOOKKARO brand, domain, legal operator & hosting accounts | **Missing owner approval** | **Blocks production invoice issuer & handover** |
| `D-13` | Hotel stay/room limits, occupancy & check-in/out cutoffs | **Missing owner approval** | Blocks live hotel publication |
| `D-14` | Restaurant party limits, sessions, turnover & reservation fees | **Missing owner approval** | Blocks live restaurant publication |
| `D-15` | Salon durations, buffers, staff rules & completion proof | **Missing owner approval** | Blocks live salon publication |
