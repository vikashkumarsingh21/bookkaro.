# BOOKKARO Production Deployment & Operations Runbook

Target infrastructure: **Hostinger VPS KVM 4** running **Coolify** (or any Docker / container host with PostgreSQL 16 + PostGIS).

---

## 1. Coolify / Hostinger KVM 4 Topology

Provision four services inside one Coolify Project (`bookkaro-prod`) on a private Docker network:

1. **`postgres` (Database)**
   - Image: `postgis/postgis:16-3.4-alpine`
   - Persistent volume: `/var/lib/postgresql/data`
   - Extensions verified on boot: `postgis`, `btree_gist` (for booking overlap exclusion)
2. **`api` (`api.<your-domain>.in`)**
   - Build: `docker/api.Dockerfile` (exposes port `4000`, non-root user `bookkaro`)
   - Healthcheck: `GET /v1/health` (liveness) and `GET /v1/ready` (DB readiness)
3. **`web` (`<your-domain>.in` & `www.<your-domain>.in`)**
   - Build: `docker/web.Dockerfile` (`output: 'standalone'`, exposes port `3000`, non-root user `nextjs`)
   - Healthcheck: `GET /`
4. **`worker` (Background Service — no public port)**
   - Build: `docker/worker.Dockerfile` (runs `node apps/worker/dist/main.js`)
   - Advisory-locked jobs: booking/amendment expiry, outbox notification dispatch, 7-day overdue billing grace/pause, and 24-hour temporary-upload retention purge.

Alternatively, run the full stack via Compose:

```bash
cp .env.production.example .env.production
# Edit .env.production with real secrets
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

---

## 2. Production `.env.production` Checklist

Ensure every item below is populated from [.env.production.example](.env.production.example) before starting `api`, `worker`, or `web`:

- **Runtime:** `NODE_ENV=production`, `APP_ENV=production`, `NEXT_PUBLIC_ENABLE_DEMO_PREVIEW=false`
- **PostgreSQL + PostGIS:** `DATABASE_URL` (`?sslmode=require`), `DATABASE_POOL_MAX=20`
- **Frontend & Strict CORS:** `FRONTEND_URL=https://bookkaro.in`, `CORS_ORIGIN=https://bookkaro.in,https://www.bookkaro.in`, `CSRF_TRUSTED_ORIGINS=https://bookkaro.in,https://www.bookkaro.in`, `NEXT_PUBLIC_API_URL=https://api.bookkaro.in`, `NEXT_PUBLIC_SITE_URL=https://bookkaro.in`
- **Supabase Auth & Storage:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `PRIVATE_EVIDENCE_BUCKET=private-evidence`, `PUBLIC_MEDIA_BUCKET=public-media`
- **Admin & Partner Portal:** `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`, `PORTAL_JWT_SECRET` (64-char hex)
- **Transactional Email (Resend / SMTP):** `RESEND_API_KEY`, `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`
- **Meta WhatsApp Cloud API (INR):** `WHATSAPP_API_BASE_URL`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`
- **TRAI DLT SMS Gateway:** `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID`, `SMS_DLT_ENTITY_ID`
- **Observability & Worker:** `SENTRY_DSN`, `LOG_LEVEL=info`, `WORKER_POLL_INTERVAL_MS=5000`

---

## 3. Database Migration & Live Verification

Run migrations idempotently against the production/staging database and verify all extensions and core tables:

```bash
DATABASE_URL="postgresql://..." npm run db:migrate:prod
```

Before opening public traffic, run the live DB concurrency/RLS suite and end-to-end booking flow check against staging:

```bash
DATABASE_URL="postgresql://..." npm run test:live-db
API_BASE_URL="https://api.<your-domain>.in/v1" npm run test:booking-flow
```

Verify readiness endpoints after deploy:

```bash
curl -fsS https://api.<your-domain>.in/v1/health
curl -fsS https://api.<your-domain>.in/v1/ready
```

---

## 4. Daily PostgreSQL Backups to Cloudflare R2 & Restore Drill

### Daily Automated Backup (Cron at 02:30 IST / 21:00 UTC)

Configure `rclone` with a `r2` remote pointing to your Cloudflare R2 bucket (`bookkaro-db-backups`), then add to root crontab (`crontab -e`):

```cron
0 21 * * * pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl | gzip > /tmp/bookkaro_$(date +\%F).dump.gz && rclone copy /tmp/bookkaro_$(date +\%F).dump.gz r2:bookkaro-db-backups/daily/ && rm -f /tmp/bookkaro_$(date +\%F).dump.gz
```

### Monthly Restore Drill (Staging Verification)

```bash
rclone copy r2:bookkaro-db-backups/daily/bookkaro_YYYY-MM-DD.dump.gz /tmp/
gunzip /tmp/bookkaro_YYYY-MM-DD.dump.gz
pg_restore --clean --if-exists --no-owner --dbname="$STAGING_DATABASE_URL" /tmp/bookkaro_YYYY-MM-DD.dump
DATABASE_URL="$STAGING_DATABASE_URL" npm run db:migrate:prod
```
