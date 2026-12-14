import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyAgreedRounding,
  assertSafeMinorAmount,
  calculateCommissionMinor,
  formatCsvNumericCell,
  normalizeRateToFraction,
  sanitizeCsvTextCell,
  type AuthenticatedPrincipal,
} from '@bookkaro/contracts';
import { evaluateAuthorization } from '../apps/api/dist/auth/permissions.js';
import {
  computeInvoiceBalanceSummary,
  evaluateCompletionBillingEligibility,
} from '../apps/api/dist/commercial/money-engine.js';

// 1. Exact money, rate normalization, and rounding boundaries
assert.equal(normalizeRateToFraction({ kind: 'PERCENT', value: 8 }), '0.080000');
assert.equal(normalizeRateToFraction({ kind: 'BASIS_POINTS', value: 800 }), '0.080000');
assert.equal(normalizeRateToFraction({ kind: 'FRACTION', value: '0.08' }), '0.080000');
assert.equal(calculateCommissionMinor(150000, '0.080000', 'HALF_UP'), 12000);

assert.equal(applyAgreedRounding(5n, 2n, 'HALF_UP'), 3n);
assert.equal(applyAgreedRounding(5n, 2n, 'HALF_EVEN'), 2n);
assert.equal(applyAgreedRounding(7n, 2n, 'HALF_EVEN'), 4n);
assert.equal(applyAgreedRounding(5n, 2n, 'FLOOR'), 2n);
assert.equal(applyAgreedRounding(5n, 2n, 'CEIL'), 3n);

assert.throws(() => normalizeRateToFraction({ kind: 'PERCENT', value: 120 }));
assert.throws(() => normalizeRateToFraction({ kind: 'FRACTION', value: '0.1234567' }));
assert.throws(() => assertSafeMinorAmount(Number.MAX_SAFE_INTEGER + 1));
assert.throws(() => assertSafeMinorAmount(-100, false));

// 2. Category-aware completion eligibility & mode-change preservation
const commAccrual = evaluateCompletionBillingEligibility({
  bookingId: 'bk-1',
  providerId: 'prov-1',
  categoryCode: 'HOTEL_STAY',
  bookingState: 'COMPLETED',
  completionVersion: 2,
  finalBillVersion: 1,
  expectedFinalBillVersion: 1,
  fulfilmentEvidenceVerified: true,
  agreementSnapshot: {
    agreementId: 'ag-comm-old',
    planVersionId: 'plan-comm-v1',
    mode: 'COMMISSION',
    rateFraction: '0.080000',
    roundingMode: 'HALF_UP',
    includeExtras: false,
  },
  billComponents: {
    stayChargeMinor: 150000,
    approvedExtrasMinor: 25000,
  },
});
assert.equal(commAccrual.classification, 'ACCRUED');
if (commAccrual.classification === 'ACCRUED') {
  assert.equal(commAccrual.eligibleBaseMinor, 150000);
  assert.equal(commAccrual.commissionMinor, 12000);
  assert.equal(commAccrual.agreementId, 'ag-comm-old');
}

// Booked under SUBSCRIPTION -> completes after switch to COMMISSION -> no per-booking commission
const subNoComm = evaluateCompletionBillingEligibility({
  bookingId: 'bk-2',
  providerId: 'prov-1',
  categoryCode: 'SALON_APPOINTMENT',
  bookingState: 'COMPLETED',
  completionVersion: 2,
  finalBillVersion: 1,
  expectedFinalBillVersion: 1,
  fulfilmentEvidenceVerified: true,
  agreementSnapshot: {
    agreementId: 'ag-sub-old',
    planVersionId: 'plan-sub-v1',
    mode: 'SUBSCRIPTION',
  },
  billComponents: { serviceChargeMinor: 120000 },
});
assert.equal(subNoComm.classification, 'INELIGIBLE_SUBSCRIPTION');

// Restaurant meal charges excluded unless explicitly authorized
const restExcluded = evaluateCompletionBillingEligibility({
  bookingId: 'bk-3',
  providerId: 'prov-2',
  categoryCode: 'RESTAURANT_TABLE',
  bookingState: 'COMPLETED',
  completionVersion: 2,
  finalBillVersion: 1,
  expectedFinalBillVersion: 1,
  fulfilmentEvidenceVerified: true,
  agreementSnapshot: {
    agreementId: 'ag-rest',
    planVersionId: 'plan-rest-v1',
    mode: 'COMMISSION',
    rateFraction: '0.080000',
    includeRestaurantMeals: false,
  },
  billComponents: {
    reservationChargeMinor: 50000,
    approvedMealBillMinor: 200000,
  },
});
assert.equal(restExcluded.classification, 'ACCRUED');
if (restExcluded.classification === 'ACCRUED') {
  assert.equal(restExcluded.eligibleBaseMinor, 50000);
  assert.equal(restExcluded.commissionMinor, 4000);
}

// Non-completed state creates no commission
const noShow = evaluateCompletionBillingEligibility({
  bookingId: 'bk-4',
  providerId: 'prov-1',
  categoryCode: 'HOTEL_STAY',
  bookingState: 'NO_SHOW',
  completionVersion: null,
  finalBillVersion: null,
  expectedFinalBillVersion: null,
  fulfilmentEvidenceVerified: false,
  agreementSnapshot: { agreementId: 'ag-1', planVersionId: 'p-1', mode: 'COMMISSION' },
  billComponents: {},
});
assert.equal(noShow.classification, 'INELIGIBLE_STATE');

// Mismatched final bill version enters blocked exception (never silent zero)
const blockedMismatch = evaluateCompletionBillingEligibility({
  bookingId: 'bk-5',
  providerId: 'prov-1',
  categoryCode: 'HOTEL_STAY',
  bookingState: 'COMPLETED',
  completionVersion: 2,
  finalBillVersion: 2,
  expectedFinalBillVersion: 1,
  fulfilmentEvidenceVerified: true,
  agreementSnapshot: {
    agreementId: 'ag-1',
    planVersionId: 'p-1',
    mode: 'COMMISSION',
    rateFraction: '0.080000',
  },
  billComponents: { stayChargeMinor: 150000 },
});
assert.equal(blockedMismatch.classification, 'BLOCKED_EXCEPTION');

// 3. Invoice balance & overpayment visibility (no Math.max(0) masking)
const overpaid = computeInvoiceBalanceSummary({
  subtotalMinor: 12000,
  taxMinor: 0,
  debitAdjustmentMinor: 0,
  creditAdjustmentMinor: 4000,
  allocatedReceiptMinor: 12000,
});
assert.equal(overpaid.remainingBalanceMinor, -4000);
assert.equal(overpaid.overpaymentMinor, 4000);

// 4. CSV formula-injection protection & negative credit preservation
assert.equal(sanitizeCsvTextCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
assert.equal(sanitizeCsvTextCell('+1+1'), '"\'+1+1"');
assert.equal(sanitizeCsvTextCell('-SUM(A1)'), '"\'-SUM(A1)"');
assert.equal(sanitizeCsvTextCell('@evil'), '"\'@evil"');
assert.equal(sanitizeCsvTextCell('  =2+2'), '"\'  =2+2"');
assert.equal(formatCsvNumericCell(-12000), '-12000');

// 5. RBAC & MFA checks
const financeAal1: AuthenticatedPrincipal = {
  userId: 'u-fin',
  phoneE164: '+919800000001',
  email: null,
  phoneVerified: true,
  aal: 'aal1',
  tokenIssuedAtSec: 1700000000,
  accountStatus: 'ACTIVE',
  platformRoles: ['FINANCE_ADMIN'],
  memberships: [],
};
const financeAal2: AuthenticatedPrincipal = { ...financeAal1, aal: 'aal2' };
const supportUser: AuthenticatedPrincipal = {
  ...financeAal1,
  userId: 'u-sup',
  platformRoles: ['SUPPORT_AGENT'],
};
const providerOwner: AuthenticatedPrincipal = {
  ...financeAal1,
  userId: 'u-own',
  platformRoles: [],
  memberships: [
    { id: 'm-1', providerId: 'prov-1', branchId: null, role: 'PROVIDER_OWNER', status: 'ACTIVE' },
  ],
};
const serviceStaff: AuthenticatedPrincipal = {
  ...financeAal1,
  userId: 'u-stf',
  platformRoles: [],
  memberships: [
    { id: 'm-2', providerId: 'prov-1', branchId: 'br-1', role: 'SERVICE_STAFF', status: 'ACTIVE' },
  ],
};

assert.deepEqual(evaluateAuthorization(financeAal1, 'INVOICE_ISSUE'), {
  allowed: false,
  reason: 'MFA_REQUIRED',
});
assert.equal(evaluateAuthorization(financeAal2, 'INVOICE_ISSUE').allowed, true);
assert.equal(evaluateAuthorization(financeAal2, 'ADJUSTMENT_APPROVE_POST').allowed, true);
assert.equal(evaluateAuthorization(supportUser, 'ADJUSTMENT_REQUEST').allowed, true);
assert.equal(evaluateAuthorization(supportUser, 'ADJUSTMENT_APPROVE_POST').allowed, false);
assert.equal(
  evaluateAuthorization(providerOwner, 'INVOICE_READ', { providerId: 'prov-1' }).allowed,
  true,
);
assert.equal(
  evaluateAuthorization(providerOwner, 'INVOICE_READ', { providerId: 'prov-2' }).allowed,
  false,
);
assert.equal(
  evaluateAuthorization(serviceStaff, 'INVOICE_READ', { providerId: 'prov-1', branchId: 'br-1' })
    .allowed,
  false,
);

// 6. SQL migration integrity checks
const root = process.cwd();
const m21 = fs.readFileSync(
  path.join(root, 'database/migrations/0021_commercial_plans_and_agreements.sql'),
  'utf8',
);
const m22 = fs.readFileSync(
  path.join(root, 'database/migrations/0022_financial_ledger_and_invoices.sql'),
  'utf8',
);
const m23 = fs.readFileSync(
  path.join(root, 'database/migrations/0023_receipts_reconciliation_and_rls.sql'),
  'utf8',
);

assert.ok(m21.includes('trg_immutable_published_plan'));
assert.ok(m21.includes('billing_issuer_configs'));
assert.ok(m21.includes('billing_consumer_checkpoints'));
assert.ok(m22.includes('trg_immutable_issued_invoice'));
assert.ok(m22.includes('trg_protect_financial_line_immutability'));
assert.ok(m22.includes('uq_fle_one_commission_per_booking'));
assert.ok(m23.includes('UNIQUE (payment_source, external_reference)'));
assert.ok(m23.includes('ENABLE ROW LEVEL SECURITY'));

console.log('BOOKKARO Milestone 7 commercial, billing, ledger, reconciliation, and RBAC tests passed.');
