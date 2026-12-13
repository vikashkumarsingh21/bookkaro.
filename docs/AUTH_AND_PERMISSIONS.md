# BOOKKARO Authentication & Permissions (Milestone 2)

## Authentication & Session Revocation
- **Frontend (`apps/web`)**: Uses `@supabase/ssr` request-specific server clients (`supabase.auth.getUser()`) and browser client for phone OTP (`+91` normalized E.164, 60s resend cooldown, sanitized internal `next` return URLs).
- **Backend (`apps/api`)**: `SupabaseAuthGuard` verifies JWT signature, issuer, audience, expiry (`exp`), and subject (`sub`) via `jose`, then queries `bookkaro.profiles` to enforce `status = 'ACTIVE'` and `claims.iat >= revoked_before` so revoked sessions fail immediately on the next request.
- **Privileged MFA**: `VERIFICATION_ADMIN`, `SUPPORT_AGENT`, `FINANCE_ADMIN`, and `SUPER_ADMIN` require `aal === 'aal2'` in the current session for privileged actions (`DOCUMENT_REVIEW`, `AUDIT_READ`, `ADMIN_OVERRIDE`).
- **Admin Bootstrap**: Controlled manual SQL procedure in `database/scripts/bootstrap-admin.sql`; no public admin signup or hard-coded passwords exist.

## Role / Action / Scope Matrix

| Role | Scope | Permitted Actions | Restricted / Blocked |
| :--- | :--- | :--- | :--- |
| `CUSTOMER` | Own `userId` | `PROFILE_READ_OWN`, `PROFILE_UPDATE_OWN` (allowlisted), `PROVIDER_DRAFT_CREATE`, `INVITATION_ACCEPT` | Cannot access other users' profiles or change role/status |
| `PROVIDER_OWNER` | Own `providerId` | Provider/branch CRUD, `MEMBERSHIP_LIST`/`REVOKE`, `INVITATION_CREATE`/`REVOKE`, `DOCUMENT_UPLOAD`/`DOWNLOAD`, `AUDIT_READ` | Cannot access other providers or self-verify/publish |
| `BRANCH_MANAGER` | `(providerId, branchId)` | `PROVIDER_READ`, `BRANCH_READ`, `BRANCH_UPDATE`, `MEMBERSHIP_LIST` (for assigned branch) | Cannot access other branches; missing `branchId` is denied |
| `SERVICE_STAFF` | `(providerId, branchId)` | `BRANCH_READ` (assigned branch only) | Cannot edit provider, invite staff, or upload/download docs |
| `SALES_ONBOARDING` | Platform | `PROVIDER_READ`, `BRANCH_READ` | Cannot perform `DOCUMENT_REVIEW` or `ADMIN_OVERRIDE` |
| `VERIFICATION_ADMIN` | Platform (`aal2`) | `PROVIDER_READ`, `BRANCH_READ`, `DOCUMENT_DOWNLOAD`, `DOCUMENT_REVIEW`, `AUDIT_READ` | Requires `aal2` MFA; cannot perform `ADMIN_OVERRIDE` |
| `SUPPORT_AGENT` | Platform (`aal2`) | `PROVIDER_READ`, `BRANCH_READ`, `AUDIT_READ` | Cannot edit financial records, roles, or `ADMIN_OVERRIDE` |
| `FINANCE_ADMIN` | Platform (`aal2`) | `PROVIDER_READ`, `BRANCH_READ`, `AUDIT_READ` | Cannot fabricate completion evidence or `ADMIN_OVERRIDE` |
| `SUPER_ADMIN` | Platform (`aal2`) | All platform read/review/audit + `ADMIN_OVERRIDE` | Requires `aal2` MFA + reason + audit trail |
