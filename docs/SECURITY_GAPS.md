# BOOKKARO Security Gaps & Verification Register (Milestone 11)

Reference: OWASP ASVS 5.0.0 (`NFR-009`–`NFR-014`).

## 1. Verified Controls (Unit / Static / Regression)
- RBAC matrix (`apps/api/src/auth/permissions.ts`) separates Customer, Provider Owner, Branch Manager, Service Staff, Sales/Onboarding, Verification/Trust Admin, Support Agent, Finance Admin, and Super Admin.
- Privileged platform actions require `aal2` MFA.
- All 15 API controllers use `@Controller()` (under global `/v1`), `@UseGuards(SupabaseAuthGuard)` (except `health` and public discovery/reviews), and `req.principal!` (locked by `tests/milestone9-qa-security.test.ts`).
- XSS (`sanitizeRichTextHtml`), CSV formula injection (`sanitizeCsvTextCell`), parameterized SQL (`pg`), and private `noindex` layouts (`/admin`, `/provider`, `/notifications`, `/bookings`) are verified.

## 2. Unverified / Blocked Security Controls
- **Live PostgreSQL RLS (`NFR-011`)**: RLS policies exist in migrations `0007`, `0011`, `0014`, `0017`, `0020`, `0023`, `0025`, but live role-switching negative tests (`NOT RUN` locally) are required before release.
- **Live Supabase Auth / MFA / Storage (`FR-001`, `NFR-010`, `NFR-012`)**: Live JWT JWKS, token revocation, and 5-minute signed private bucket URLs are `BLOCKED` locally.
- **Rate Limiting & Dependency/Penetration Scan (`NFR-009`, `NFR-013`)**: Production API rate-limiter middleware (`429`), `npm audit`, TLS >= 1.2 termination, and staging penetration testing remain to be executed.
