import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SignJWT } from 'jose';
import type { AuthenticatedPrincipal } from '../packages/contracts/dist/index.js';
import { verifySupabaseAccessToken } from '../apps/api/dist/auth/jwt-verifier.js';
import { evaluateAuthorization } from '../apps/api/dist/auth/permissions.js';
import {
  buildOpaquePrivateObjectKey,
  MAX_DOCUMENT_BYTES,
  validateDocumentUploadMeta,
  verifyMagicBytes,
} from '../apps/api/dist/storage/file-validation.js';

// 1. Verify ordered SQL migrations and critical security invariants
const migrations = [
  'database/migrations/0001_extensions_and_schemas.sql',
  'database/migrations/0002_profiles_and_sessions.sql',
  'database/migrations/0003_providers_and_branches.sql',
  'database/migrations/0004_memberships_and_invitations.sql',
  'database/migrations/0005_categories_policies_commercial.sql',
  'database/migrations/0006_documents_media_and_audit.sql',
  'database/migrations/0007_rls_and_storage_policies.sql',
];
const combinedSql = migrations
  .map((p) => readFileSync(resolve(process.cwd(), p), 'utf8'))
  .join('\n');

assert.match(combinedSql, /CREATE EXTENSION IF NOT EXISTS postgis/);
assert.match(combinedSql, /CREATE EXTENSION IF NOT EXISTS btree_gist/);
assert.match(combinedSql, /UNIQUE \(id, provider_id\)/);
assert.match(combinedSql, /chk_membership_branch_scope/);
assert.match(combinedSql, /prevent_published_policy_mutation/);
assert.match(combinedSql, /prevent_audit_mutation/);
assert.match(combinedSql, /ENABLE ROW LEVEL SECURITY/);
assert.match(combinedSql, /bookkaro_public\.published_branches/);
assert.match(combinedSql, /SECURITY DEFINER[\s\S]*?SET search_path = bookkaro, pg_catalog/);

// 2. Verify JWT verification (valid, tampered, expired, wrong issuer)
const secret = 'test-only-hs256-secret-at-least-32-bytes-long';
const issuer = 'https://demo.supabase.co/auth/v1';
const audience = 'authenticated';

const validJwt = await new SignJWT({ aal: 'aal2', phone: '+919876543210' })
  .setProtectedHeader({ alg: 'HS256' })
  .setSubject('user-1')
  .setIssuer(issuer)
  .setAudience(audience)
  .setIssuedAt()
  .setExpirationTime('10m')
  .sign(new TextEncoder().encode(secret));

const claims = await verifySupabaseAccessToken(validJwt, { issuer, audience, secret });
assert.equal(claims.sub, 'user-1');
assert.equal(claims.aal, 'aal2');

await assert.rejects(() =>
  verifySupabaseAccessToken(`${validJwt}tampered`, { issuer, audience, secret }),
);
await assert.rejects(() =>
  verifySupabaseAccessToken(validJwt, { issuer: 'https://wrong.example', audience, secret }),
);

const expiredJwt = await new SignJWT({ aal: 'aal1' })
  .setProtectedHeader({ alg: 'HS256' })
  .setSubject('user-1')
  .setIssuer(issuer)
  .setAudience(audience)
  .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
  .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
  .sign(new TextEncoder().encode(secret));

await assert.rejects(() =>
  verifySupabaseAccessToken(expiredJwt, { issuer, audience, secret }),
);

// 3. Verify RBAC matrix (two providers, two branches, all roles, MFA enforcement)
const providerA = 'prov-a';
const providerB = 'prov-b';
const branchA1 = 'branch-a1';
const branchA2 = 'branch-a2';

const ownerA: AuthenticatedPrincipal = {
  userId: 'owner-a',
  phoneE164: '+919800000001',
  email: null,
  phoneVerified: true,
  aal: 'aal1',
  tokenIssuedAtSec: 1000,
  accountStatus: 'ACTIVE',
  platformRoles: [],
  memberships: [
    { id: 'm1', providerId: providerA, branchId: null, role: 'PROVIDER_OWNER', status: 'ACTIVE' },
  ],
};

assert.equal(
  evaluateAuthorization(ownerA, 'PROVIDER_UPDATE', { providerId: providerA }).allowed,
  true,
);
assert.equal(
  evaluateAuthorization(ownerA, 'PROVIDER_UPDATE', { providerId: providerB }).allowed,
  false,
);
assert.equal(
  evaluateAuthorization(ownerA, 'DOCUMENT_DOWNLOAD', { providerId: providerB }).allowed,
  false,
);

const branchMgrA1: AuthenticatedPrincipal = {
  ...ownerA,
  userId: 'mgr-a1',
  memberships: [
    { id: 'm2', providerId: providerA, branchId: branchA1, role: 'BRANCH_MANAGER', status: 'ACTIVE' },
  ],
};

assert.equal(
  evaluateAuthorization(branchMgrA1, 'BRANCH_UPDATE', { providerId: providerA, branchId: branchA1 })
    .allowed,
  true,
);
assert.equal(
  evaluateAuthorization(branchMgrA1, 'BRANCH_UPDATE', { providerId: providerA, branchId: branchA2 })
    .allowed,
  false,
);
// Missing branch scope must NEVER grant provider-wide access
assert.equal(
  evaluateAuthorization(branchMgrA1, 'BRANCH_UPDATE', { providerId: providerA }).allowed,
  false,
);

const serviceStaffA1: AuthenticatedPrincipal = {
  ...ownerA,
  userId: 'staff-a1',
  memberships: [
    { id: 'm3', providerId: providerA, branchId: branchA1, role: 'SERVICE_STAFF', status: 'ACTIVE' },
  ],
};
assert.equal(
  evaluateAuthorization(serviceStaffA1, 'BRANCH_READ', { providerId: providerA, branchId: branchA1 })
    .allowed,
  true,
);
assert.equal(
  evaluateAuthorization(serviceStaffA1, 'INVITATION_CREATE', {
    providerId: providerA,
    branchId: branchA1,
  }).allowed,
  false,
);

const verificationAdminNoMfa: AuthenticatedPrincipal = {
  ...ownerA,
  userId: 'ver-admin',
  aal: 'aal1',
  platformRoles: ['VERIFICATION_ADMIN'],
  memberships: [],
};
const mfaCheck = evaluateAuthorization(verificationAdminNoMfa, 'DOCUMENT_REVIEW', {
  providerId: providerA,
});
assert.equal(mfaCheck.allowed, false);
if (!mfaCheck.allowed) {
  assert.equal(mfaCheck.reason, 'MFA_REQUIRED');
}

const verificationAdminWithMfa: AuthenticatedPrincipal = {
  ...verificationAdminNoMfa,
  aal: 'aal2',
};
assert.equal(
  evaluateAuthorization(verificationAdminWithMfa, 'DOCUMENT_REVIEW', { providerId: providerA })
    .allowed,
  true,
);

const salesUser: AuthenticatedPrincipal = {
  ...ownerA,
  userId: 'sales-1',
  aal: 'aal2',
  platformRoles: ['SALES_ONBOARDING'],
  memberships: [],
};
assert.equal(
  evaluateAuthorization(salesUser, 'DOCUMENT_REVIEW', { providerId: providerA }).allowed,
  false,
);

const suspendedUser: AuthenticatedPrincipal = {
  ...ownerA,
  accountStatus: 'SUSPENDED',
};
assert.equal(
  evaluateAuthorization(suspendedUser, 'PROFILE_READ_OWN', { targetUserId: ownerA.userId }).allowed,
  false,
);

// 4. Verify private storage validation & magic bytes
assert.equal(validateDocumentUploadMeta('application/pdf', 1024), 'application/pdf');
assert.throws(() => validateDocumentUploadMeta('application/pdf', MAX_DOCUMENT_BYTES + 1));
assert.throws(() => validateDocumentUploadMeta('text/html', 512));

const pdfHeaderBase64 = Buffer.from('%PDF-1.7\n').toString('base64');
const pngHeaderBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString(
  'base64',
);
assert.equal(verifyMagicBytes('application/pdf', pdfHeaderBase64), true);
assert.equal(verifyMagicBytes('application/pdf', pngHeaderBase64), false);
assert.equal(verifyMagicBytes('image/png', pngHeaderBase64), true);

const opaqueKey = buildOpaquePrivateObjectKey(providerA, 'application/pdf');
assert.ok(opaqueKey.startsWith(`private/${providerA}/`));
assert.ok(opaqueKey.endsWith('.pdf'));

console.log('BOOKKARO Milestone 2 security, RBAC, JWT, storage, and migration tests passed.');
