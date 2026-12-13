# BOOKKARO Booking Concurrency & Integrity Results (Milestone 9)

| Check ID | Invariant | Method | Result | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `CONC-01` | `REQUESTED` holds zero capacity; `CONFIRMED` commits atomic allocation | Code & SQL migration inspection (`0012`–`0013`, `booking-engine.service.ts`) | **IMPLEMENTED / LIVE DB NOT RUN** | Advisory branch lock (`pg_advisory_xact_lock`) + canonical bucket locking + `btree_gist` exclusion constraint present. |
| `CONC-02` | Concurrent acceptance of final room/table/staff resource | Multi-connection PostgreSQL | **BLOCKED (NOT RUN)** | Requires live PostgreSQL instance (`psql`/`docker` absent locally). |
| `CONC-03` | Concurrent overlapping agreement activation / duplicate commission accrual / receipt overspend | SQL constraints (`0005`, `0021`–`0023`) + unit tests (`milestone7`) | **UNIT PASS / LIVE DB NOT RUN** | `EXCLUDE USING gist`, `uq_fle_one_commission_per_booking`, `UNIQUE (payment_source, external_reference)` verified in SQL. |
| `CONC-04` | Worker outbox retries & independent `BILLING_LEDGER_CONSUMER` checkpoint | Code inspection (`outbox-processor.ts`, `billing-consumer.ts`) | **IMPLEMENTED / LIVE DB NOT RUN** | `FOR UPDATE SKIP LOCKED` + `outbox_consumer_dedup` composite PK. |
