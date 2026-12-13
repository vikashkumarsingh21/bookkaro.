# BOOKKARO Final Handover Checklist (Axivon → BOOKKARO)

| Item | Status | Evidence / Notes |
| :--- | :--- | :--- |
| Source code & GitHub repository ownership | **Pending Remote Push** | Local workspace complete; client GitHub repo transfer pending (`D-12`). |
| Dependency licences & lockfile | **Ready** | `package-lock.json` pinned; standard MIT/Apache/ISC workspace deps. |
| Environment variables (no secrets) | **Ready** | `.env.example` templates present; `.gitignore` excludes `.env`. |
| Reproducible migrations (`0001`–`0025`) | **Ready (Unapplied)** | All 25 ordered SQL migrations in `database/migrations/`; require live `psql` apply. |
| Isolated test/staging seed fixtures | **Ready** | Demo fixtures isolated in `apps/web/src/data/demo-businesses.ts` & tests. |
| One-time initial deployment & CI/CD | **Blocked** | Client hosting/domain/database accounts required (`D-12`). |
| Database & storage backup/restore drill | **Blocked** | Requires managed PostgreSQL PITR + Supabase Storage (`NFR-006`). |
| Monitoring & alert ownership (`AL-01`–`AL-08`) | **Pending** | Correlation IDs implemented; alert routing & on-call owners pending (`NFR-023`). |
| Operational runbooks & demo steps | **Ready** | Documented in `docs/` (`BOOKING_ENGINE.md`, `BILLING_AND_LEDGER.md`, `LOCAL_SETUP.md`). |
| Support boundary (30 calendar days) | **Documented** | Limited delivered-feature bug fixes & minor existing-UI refinements only; client pays hosting/domain/DB/3rd-party charges; no new feature development. |
