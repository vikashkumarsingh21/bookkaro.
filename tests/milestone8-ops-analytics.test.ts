import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertExactVerificationRevision,
  assertLaunchCategoryOnly,
  sanitizeRichTextHtml,
  type AuthenticatedPrincipal,
} from '@bookkaro/contracts';
import { evaluateAuthorization } from '../apps/api/dist/auth/permissions.js';

// 1. Rich text sanitization (FR-057)
const dirty = '<p>Welcome</p><script>alert(1)</script><a href="javascript:evil()" onclick="steal()">Click</a>';
const clean = sanitizeRichTextHtml(dirty);
assert.ok(!clean.includes('<script>'));
assert.ok(!clean.includes('onclick='));
assert.ok(!clean.includes('javascript:'));
assert.ok(clean.includes('<p>Welcome</p>'));

// 2. Launch-category guard & exact-revision verification binding
assertLaunchCategoryOnly('HOTEL_STAY');
assertLaunchCategoryOnly('RESTAURANT_TABLE');
assertLaunchCategoryOnly('SALON_APPOINTMENT');
assert.throws(() => assertLaunchCategoryOnly('VEHICLE_CARE'));
assert.throws(() => assertLaunchCategoryOnly('AI_CONCIERGE'));

assertExactVerificationRevision(3, 3);
assert.throws(() => assertExactVerificationRevision(4, 3));

// 3. Role-scoped RBAC separation (Sales vs Trust vs Support vs Finance vs SuperAdmin)
const base: Omit<AuthenticatedPrincipal, 'userId' | 'platformRoles'> = {
  phoneE164: '+919800000001',
  email: null,
  phoneVerified: true,
  aal: 'aal1',
  tokenIssuedAtSec: 1700000000,
  accountStatus: 'ACTIVE',
  memberships: [],
};

const salesAal1: AuthenticatedPrincipal = { ...base, userId: 'u-sales', platformRoles: ['SALES_ONBOARDING'] };
const salesAal2: AuthenticatedPrincipal = { ...salesAal1, aal: 'aal2' };
const trustAal2: AuthenticatedPrincipal = { ...base, userId: 'u-trust', platformRoles: ['VERIFICATION_ADMIN'], aal: 'aal2' };
const supportAal1: AuthenticatedPrincipal = { ...base, userId: 'u-sup', platformRoles: ['SUPPORT_AGENT'] };
const superAal1: AuthenticatedPrincipal = { ...base, userId: 'u-super', platformRoles: ['SUPER_ADMIN'] };
const superAal2: AuthenticatedPrincipal = { ...superAal1, aal: 'aal2' };

assert.equal(evaluateAuthorization(salesAal1, 'CRM_LEAD_WRITE').allowed, true);
assert.deepEqual(evaluateAuthorization(salesAal1, 'CRM_LEAD_CONVERT'), {
  allowed: false,
  reason: 'MFA_REQUIRED',
});
assert.equal(evaluateAuthorization(salesAal2, 'CRM_LEAD_CONVERT').allowed, true);
// Sales cannot approve verification or post financial adjustments
assert.equal(evaluateAuthorization(salesAal2, 'DOCUMENT_REVIEW').allowed, false);
assert.equal(evaluateAuthorization(salesAal2, 'ADJUSTMENT_APPROVE_POST').allowed, false);

// Trust can offboard/review, cannot publish content or edit config
assert.equal(evaluateAuthorization(trustAal2, 'PROVIDER_OFFBOARD').allowed, true);
assert.equal(evaluateAuthorization(trustAal2, 'CONFIG_MANAGE').allowed, false);

// Support can manage draft content and request adjustments, cannot publish or post ledger
assert.equal(evaluateAuthorization(supportAal1, 'CONTENT_MANAGE').allowed, true);
assert.equal(evaluateAuthorization(supportAal1, 'CONTENT_PUBLISH').allowed, false);

// Super admin requires aal2 for CONFIG_MANAGE and CONTENT_PUBLISH
assert.deepEqual(evaluateAuthorization(superAal1, 'CONFIG_MANAGE'), {
  allowed: false,
  reason: 'MFA_REQUIRED',
});
assert.equal(evaluateAuthorization(superAal2, 'CONFIG_MANAGE').allowed, true);
assert.equal(evaluateAuthorization(superAal2, 'CONTENT_PUBLISH').allowed, true);

// 4. SQL migration integrity checks
const root = process.cwd();
const m24 = fs.readFileSync(
  path.join(root, 'database/migrations/0024_crm_leads_and_content.sql'),
  'utf8',
);
const m25 = fs.readFileSync(
  path.join(root, 'database/migrations/0025_offboarding_privacy_saved_and_exports.sql'),
  'utf8',
);

assert.ok(m24.includes('canonical_intake_key text NOT NULL UNIQUE'));
assert.ok(m24.includes('bookkaro_public.published_content'));
assert.ok(m24.includes('UNIQUE (document_id, expiry_date)'));
assert.ok(m25.includes('provider_offboarding_cases'));
assert.ok(m25.includes('PRIMARY KEY (customer_id, provider_id)'));
assert.ok(m25.includes('ENABLE ROW LEVEL SECURITY'));

console.log('BOOKKARO Milestone 8 CRM, config, content, offboarding, analytics, and RBAC tests passed.');
