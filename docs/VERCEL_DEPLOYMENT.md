# Deploy BOOKKARO as one Vercel project

A single Next.js deployment serves the website, the NestJS domain API at `/v1`, the OAuth callback and scheduled jobs. Supabase supplies PostgreSQL/PostGIS, Auth, Storage and Cron. Server-rendered pages call the same Nest controllers in-process. The browser uses same-origin `/v1`. Each Vercel instance initializes Nest once on demand.

## 1. Prepare Supabase and the database

Use separate Supabase projects for staging and production. In a terminal with Node 22.x (22.17 or newer), set `MIGRATION_DATABASE_URL` to the project's direct connection or session-mode pooler. From the repository root run:

```sh
npm ci
npm run db:migrate
npm run db:migrate
```

On a fresh database the first run applies 28 migrations and the second skips all 28 with matching checksums. Verify the private evidence and public media buckets. Back up an existing database before migration. Test suites create published fixtures and belong on disposable databases.

## 2. Configure sign-in

1. In Google Cloud, configure the OAuth consent screen and create an OAuth client of type **Web application**. Add the exact callback URL shown by the Supabase Google provider, typically `https://<project-ref>.supabase.co/auth/v1/callback`, to Google's authorized redirect URIs. Configure test users if the consent screen is in testing.
2. In Supabase **Authentication → Providers → Google**, enable Google and save that client ID and secret. The Google secret belongs in Supabase.
3. Enable the **Email** provider and email confirmations. Configure a production SMTP sender. The email link uses Supabase's standard `{{ .ConfirmationURL }}` in the **Magic Link** and **Confirm signup** templates. To support typing a code too, include `{{ .Token }}` in both messages. Email links and Google sign-in return through the same PKCE callback in the initiating browser.
4. In **Authentication → URL Configuration**, set Site URL to your final HTTPS website origin. Add its exact `/auth/callback` URL to the redirect allowlist. Add `http://localhost:3000/auth/callback` for local testing. For staging use a stable staging origin and its callback. Configure each environment against its own provider settings.
5. Enable **Phone** and configure an SMS provider for the SRS booking-contact check and existing phone accounts. A Google/email user verifies their number on their current account before their first booking submission. Staff and admin roles continue to come from the database. Enable TOTP for operations admins.

[Supabase Google configuration](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Passwordless email](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [SMTP configuration](https://supabase.com/docs/guides/auth/auth-smtp)

## 3. Import the repository once

Push the tested revision to your Git repository. In Vercel select **Add New → Project**, import that repo and choose **Next.js**, root directory **`apps/web`**, and **Node.js 22.x**. Enable **Include source files outside of the Root Directory in the Build Step**. Leave the install, build and output overrides at their defaults so `apps/web/vercel.json` can install from the root lockfile and build the workspaces. Assign a stable domain and use the same origin in Supabase and in the variables below. If migrating an existing site, verify a preview before moving the production domain.

| Vercel variable | Value for that environment |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | The HTTPS website origin |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL` | The same Supabase project origin |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase secret/service-role key for private storage, server only |
| `DATABASE_URL` | PostgreSQL transaction-pooler connection with application privileges, including access to verified phone fields in `auth.users` |
| `DATABASE_POOL_MAX` | Optional API pool limit, defaults to 4 per warm instance. Size for the project's connection budget |
| `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE` | `https://<project-ref>.supabase.co/auth/v1` and `authenticated` |
| `SUPABASE_JWT_SECRET` | Only for legacy HS256 projects. Asymmetric projects use the project JWKS |
| `CORS_ORIGIN`, `CSRF_TRUSTED_ORIGINS` | Exact web origin including HTTPS |
| `CRON_SECRET` | A random server-only secret of at least 32 characters. Use the same value in the scheduler |
| `APP_ENV`, `NEXT_PUBLIC_ENABLE_DEMO_FIXTURES` | `production`, `false`; use `staging` for staging |
| `PRIVATE_EVIDENCE_BUCKET`, `PUBLIC_MEDIA_BUCKET` | `private-evidence`, `public-media` |

Click **Deploy**. Redeploy after changing browser variables. Visit `/v1/health`, then `/v1/health/ready` (expect HTTP 200). A 503 on readiness requires checking the database, migrations and Supabase settings. Visit `/login` on the same domain.

## 4. Enable background processing on the same deployment

Enable Supabase Cron and pg_net on the project's database. In Supabase Vault create secrets named `bookkaro_origin` (your stable HTTPS origin without a trailing slash) and `bookkaro_cron_secret` (matching Vercel). Run this once in the Supabase SQL editor. It schedules an authenticated POST every minute.

```sql
select cron.schedule('bookkaro-worker-minute', '* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='bookkaro_origin') || '/api/jobs/tick',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name='bookkaro_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);
```

Check the HTTP response in `net._http_response` soon after a run. Expect 204. On protected staging deployments, configure Vercel's automation bypass header on the scheduler request using a separate Vault secret. Check actual booking expiry, inbox delivery and oldest pending event age under staging load. Each invocation processes a bounded batch. A database lock prevents overlapping ticks. During cutover retire the previous continuous worker once scheduled delivery and expiry are verified. For local development the standalone worker command is still available. [Supabase scheduling with Vault](https://supabase.com/docs/guides/functions/schedule-functions)

## 5. Run staging acceptance before sending customer traffic

1. Sign in with Google, then test email sign-in on a separate account. Link and verify a booking contact by SMS, visit the provider workspace and register a draft business. Configure the branch, geolocation, private verification evidence, policy, category offerings, capacity and signed commercial agreement through the API. Complete operations verification before publication.
2. For hotels and restaurants set `POST /v1/providers/{providerId}/branches/{branchId}/response-policy` with `expectedVersion` equal to the current branch schedule version and a `policy` containing `staffedResponseMinutes`, `cutoffMinutesBeforeStart`, and `weeklyResponseWindows`. Weekday keys run from 0 (Sunday) to 6. Each local interval has integer `startMinute` and `endMinute`. Set `closedDates` to any closed local dates. Configure actual staffed hours with each business. For salons configure eligible staff and their weekly shifts, breaks and leave. A shift accepts local start/end times and an optional weekly rule such as `{"weekdays":[1,2,3,4,5]}`. Omit the weekly filter for a daily interval. A date exception applies on its local calendar date.
3. Search every category on the production-mode web build. Submit a request, record its reference and verify the initial requested state in history. Use an owner or branch manager session to confirm. Check the occupied nights or buffered interval and the in-app updates. Exercise a stale price, network retry, denial, expiry and conflicting reschedule.
4. Enrol an operations account in TOTP, verify MFA and provision the initial reviewed platform role using the controlled bootstrap procedure. Exercise at least two distinct provider accounts, an ordinary staff account and a customer to verify tenant boundaries.
5. Exercise a real private upload/download, vendor delivery and reconciliation, commercial invoice/issuance approval, restore drill, alerts and W1 load. Track remaining product work in the release review. Promote the tested Git revision and matching environment settings after acceptance.

For rollback, promote the last compatible unified deployment and confirm that the scheduler still calls its stable domain. Preserve database records and migration history. Use the tested recovery procedure if data recovery is needed.
