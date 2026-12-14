# BOOKKARO release review · 14 December 2026

**Release decision.** The repository has a production-mode build and a locally exercised booking path for all three launch categories. Public launch is pending the product and hosted acceptance items below. No public domain, Vercel deployment, external SMS delivery or production invoice was created during this review.

The current deployment target combines Next.js and NestJS under one Vercel project. Login supports Google and email, with SMS contact verification at booking submission. The single-project deployment guide supersedes earlier topology and login instructions. A production-mode, single-port test exercised the site, JSON API, access checks and private scheduler. Chrome exercised Google PKCE, email link and email code login against a simulated Auth service, including the return to the selected page and session cookies. With a disposable PostgreSQL identity schema and locally signed JWTs, the unified API accepted an email-only identity, required a verified phone for submission, and recognized a linked verified number on the same user ID. Hosted consent, email/SMS delivery and scheduler acceptance remain pending.

## SRS coverage

The supplied 83-page v1.1 specification defines hotels, restaurants and salon/spa for launch. Its 80 FR identifiers and 24 NFR identifiers match the [104-row register](SRS_COMPLIANCE_MATRIX.csv) exactly. There are 72 MVP FRs, eight later FRs, ten use cases, 26 UAT scenarios and 15 decisions. The register's milestone status columns record historical evidence. Its Review_2026_12_14 column records current evidence for each requirement. Matching an ID or locating a controller establishes scope coverage only. The verification below supersedes earlier assertions that PostgreSQL was unavailable.

## What changed and where it was exercised

| Area | Change and evidence |
| --- | --- |
| Public discovery | Production category pages query published branches. Public detail exposes eligible published offers, scoped policy, verification label, address and review count. Empty, unavailable and sign-in states are distinct. Sample workspaces are development-only. |
| Booking creation | Server verifies the selected offer, provider, branch, current category form, policy, reviewed amount and hotel rate version. Night-specific prices and occupancy drive hotel quotes. Branch-local dates and session/service durations determine UTC instants. Concurrent retries sharing a key replay the original request. |
| Capacity | Restaurant table records acquire matching reservable capacity IDs. Confirmation commits the booking, ACCEPTED history, capacity and outbox together. Restaurant turnover and salon preparation/cleanup extend the occupied interval. Salon allocation considers shifts, breaks and leave. |
| Response and amendments | Hotels/restaurants require configured branch response windows and cutoffs. Closed dates carry the staffed budget forward. Applying a mutually approved amendment rechecks its quote and updates the effective booking interval and inventory together. |
| Customer and partner workspaces | Customers see their own booking history, withdraw pending requests and mark inbox updates as read. Owners/managers see their scoped queue and can confirm or decline with a reason. New providers can register a private draft. The operations overview verifies a platform role and a TOTP session. |
| Identity and evidence | The API checks verified phone status using trusted claims or the Supabase Auth record. Amendment reads enforce booking ownership/membership. Private upload completion reads the stored object, verifies length/signature, and computes a server-side digest. Hosted storage and identity tests remain pending. |
| Worker and billing | The continuous worker avoids overlapping local polls. Booking inbox writes and consumer deduplication share a transaction. The billing consumer calls the ledger writer. Changed final bills without classified approved components enter reconciliation. Historical events previously marked delivered or deduplicated require separate reconciliation. |
| Reports | Authorized users can download booking, invoice, lead-stage and audit-event totals. Each CSV captures the selected scope, period, timezone and a fixed database snapshot. Report kinds and tenant scope are checked at creation and download. Expired reports cannot be downloaded. A local run of the compiled continuous worker removed expired snapshots and retained the export job record. |
| Deployment | Added Vercel project configurations, workspace build commands, database readiness, checksum-compatible migration locking, a worker start command and CI. Updated application dependencies and lockfile. |

## Checks and boundaries

| Verification | Local scope |
| --- | --- |
| Installation and build | Clean `npm ci`, all five workspace builds, TypeScript, ESLint and nine smoke suites. The production dependency audit reported zero known advisories at review time. |
| Migration replay | Fresh isolated PostgreSQL 18 with PostGIS, btree_gist and pgcrypto. Applied all 28 migrations to an empty database. The second run skipped all 28 with matching checksums. Local Auth roles and `auth.uid()` were provided only for this test instance. |
| Database concurrency | A 100-session barrier for each category. One transaction won the last three-night room allocation, one table and one staff interval. The RLS check read the signed-in customer's profile and returned zero rows for another customer's profile. |
| HTTP booking path | Locally signed test identities against the real Nest server and PostgreSQL. Per category, 100 independently created tentative requests competed for the final capacity. Tests require one HTTP success and 99 explicit inventory conflicts. They also cover idempotent replay, unauthorized decisions, scoped amendment reads, committed history and buffered intervals. |
| Amendment and inbox | A failed hotel replacement keeps both original allocated nights. Restaurant and salon replacements update the booking schedule. A salon break blocks the replacement until cleared. Committed events produce customer inbox rows through the worker consumer. |
| Reports and inbox | The HTTP suite exercises all four CSV kinds, persisted booking totals after a state change, per-branch denial, MFA, permission revocation and expiry. It checks that only the recipient can mark an inbox item read and that repeated reads preserve its timestamp. |
| Browser | Desktop Chrome against the local production build. Published results, hotel price review, sign-in handoff, admin/provider redirects and responsive discovery at 320, 360, 390, 768 and 1440 pixels. All three category results and branch detail navigation exercised at 360 px. |
| Hosted systems | Supabase phone OTP, production signing keys, hosted MFA, signed object URLs, Vercel routing, deployment rollback, real notifications and scheduled worker execution on Vercel still require staging evidence. GitHub Actions was configured locally. |

## Remaining work by product area

| SRS area | What is still required for launch acceptance |
| --- | --- |
| Identity, providers and privacy · FR-001–014 | Exercise real SMS/refresh/logout/revocation, entitlements, multi-branch onboarding and evidence review. Finish user-facing preferences, consent/export/deletion tracking, automated temporary-file cleanup and the full verification/renewal workspace. Verify newly added branches independently against publication rules. |
| Discovery · FR-015–022 | Integrate selected PIN and origin geocoding, expose distance presets against the selected origin, and validate ranking and category-specific availability filters. Finish customer favourites and review-display workflows. |
| Inventory and booking · FR-023–041, FR-070–071 | Complete time-specific public advisory availability for all categories, including table occupation, staff shifts, exceptions and existing holds. Validate manual blocks, overnight sessions, suspensions, late decisions, retries after process loss, cancellation/expiry races, no-shows and every UAT on staging. Extend the customer/provider UI to cover amendments, confirmed-booking cancellation policies, fulfilment and bill approvals end to end. |
| Notifications, reviews and support · FR-042–050 | Integrate an approved external vendor and its delivery/retry handling. Exercise reminders after an outage. Finish review/moderation, support attachments, appeals and support-agent UI. |
| Operations · FR-051–058 | Expand the operations dashboard and provider registration into complete CRM, multi-branch setup, verified publication, content/configuration and offboarding workflows. Verify procedure, audit records and permissions per role. |
| Commercial · FR-059–068 | Approve the actual issuer, tax treatment, plans and rounding. Exercise changed final bills, categorized components, commission/subscription separation, receipts, invoice immutability, adjustments, role-specific statements and CSV reconciliation using realistic fixtures. Validate finance totals against issued documents, the report UI and realistic permission sets. Large asynchronous detail exports remain outstanding. |
| Localization and public pages · FR-078–079 | Finish Hindi UI and human translation review, metadata/canonical coverage for actual published branches and accessibility testing of the live path. |
| Non-functional · NFR-001–024 | Execute W1 in production-like infrastructure with the specified representative data, load and durations. Run independent tenant/branch permission coverage, hosted MFA/storage checks, alert delivery, 30-minute worker outage recovery, PITR restore, timed rollback, accessibility audit and moderated usability sessions. |

**Later-phase scope.** FR-069, FR-072–077 and FR-080 cover online payments/refunds, healthcare, cabs, events, home services, travel, optional AI and vehicle care. Pilot customer payments go directly to the provider.

## Handover

Use the [deployment guide](VERCEL_DEPLOYMENT.md) for exact root directories, environment variable placement, migration order and worker commands. Use `npm run test:live-db` and `npm run test:booking-flow` only on a disposable migrated database with sufficient PostgreSQL connections. Both suites create fixtures, including published providers. The HTTP suite requires `TEST_DATABASE_URL`. The SQL suite reads `MIGRATION_DATABASE_URL` or `DATABASE_URL`.
