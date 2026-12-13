# BOOKKARO End-to-End Test Results (Milestone 9)

| Test ID | Flow | Environment | Result | Notes / Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `E2E-HOTEL-01` | Hotel discovery, nightly `[check-in, check-out)`, occupancy, request (`REQUESTED` = 0 hold), accept, cancel, reschedule, completion, review | Local unit/contract (`milestone3`–`milestone7`) + **Live DB NOT RUN** | **PARTIAL (Unit Pass / Live DB Blocked)** | Pure validators & state-machine contracts pass; live PostgreSQL transaction execution blocked (no local DB). |
| `E2E-REST-01` | Restaurant tables, single-table `seat_capacity >= party_size`, session + turnover overlap, no-show & challenge | Local unit/contract (`milestone3`–`milestone6`) + **Live DB NOT RUN** | **PARTIAL (Unit Pass / Live DB Blocked)** | Pure validators & contracts pass; live `btree_gist` exclusion check blocked (no local DB). |
| `E2E-SALON-01` | Salon service, staff eligibility, prep+duration+cleanup buffer, reschedule, completion, review | Local unit/contract (`milestone3`–`milestone6`) + **Live DB NOT RUN** | **PARTIAL (Unit Pass / Live DB Blocked)** | Pure validators & contracts pass; live PostgreSQL execution blocked (no local DB). |
| `E2E-UI-01` | Customer/Provider/Admin Next.js production build & route compilation (13/13 routes) | Local `next build` (`task-775`) | **PASS** | `npm run build --workspace=@bookkaro/web` compiled all 13 static/dynamic routes with exit code `0`. |
