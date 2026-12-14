export type CommercialMode = 'SUBSCRIPTION' | 'COMMISSION';

export type RoundingMode = 'HALF_UP' | 'HALF_EVEN' | 'FLOOR' | 'CEIL';

export type RoundingStage = 'PER_BOOKING' | 'PER_LINE_COMPONENT';

export type FinancialLineType =
  | 'SUBSCRIPTION_CHARGE'
  | 'COMMISSION_ACCRUAL'
  | 'TAX_COMPONENT'
  | 'DEBIT_ADJUSTMENT'
  | 'CREDIT_ADJUSTMENT'
  | 'REVERSAL';

export type InvoiceKind = 'SUBSCRIPTION' | 'COMMISSION' | 'ADJUSTMENT_SUPPLEMENTAL';

export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'VOID';

export type PaymentSource =
  | 'BANK_NEFT_IMPS'
  | 'UPI_SETTLEMENT'
  | 'OFFLINE_CHEQUE'
  | 'MANUAL_FINANCE_ENTRY';

export type ReconciliationState =
  | 'REPORTED'
  | 'VERIFIED'
  | 'PARTIALLY_ALLOCATED'
  | 'FULLY_ALLOCATED'
  | 'DISPUTED_CONFLICT';

export type BillingExceptionStatus = 'OPEN' | 'REPROCESSED' | 'WAIVED' | 'RESOLVED';

export type AdjustmentStatus = 'REQUESTED' | 'APPROVED_POSTED' | 'REJECTED';

export type BillingDisputeStatus =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'RESOLVED_ADJUSTED'
  | 'RESOLVED_UPHELD'
  | 'CLOSED';

export interface RoundingRule {
  mode: RoundingMode;
  scale: 0;
  stage: RoundingStage;
}

export interface RateInput {
  kind: 'PERCENT' | 'BASIS_POINTS' | 'FRACTION';
  value: string | number;
}

/**
 * Validates and asserts an integer minor-unit (INR paise) amount within safe bounds.
 */
export function assertSafeMinorAmount(amount: number | bigint, allowNegative = false): bigint {
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || !Number.isSafeInteger(amount)) {
      throw new Error(`Invalid minor-unit money value: ${String(amount)}`);
    }
    const big = BigInt(amount);
    if (!allowNegative && big < 0n) {
      throw new Error('Negative minor-unit amount is not permitted here.');
    }
    return big;
  }
  if (!allowNegative && amount < 0n) {
    throw new Error('Negative minor-unit amount is not permitted here.');
  }
  if (amount > BigInt(Number.MAX_SAFE_INTEGER) || amount < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error('Money value exceeds safe integer API serialization bounds.');
  }
  return amount;
}

/**
 * Parses a decimal string into scaled integer BigInt (scale = 6) without binary floating point.
 */
function parseDecimalToScaled(raw: string, shiftDecimals: number): bigint {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid non-negative decimal rate: "${raw}"`);
  }
  const [intPart = '0', fracPart = ''] = trimmed.split('.');
  const maxFrac = 6 - shiftDecimals;
  if (fracPart.length > maxFrac) {
    throw new Error(`Excessive decimal precision in rate "${raw}"`);
  }
  const paddedFrac = fracPart.padEnd(maxFrac, '0');
  return BigInt(`${intPart}${paddedFrac}`);
}

/**
 * Normalizes PERCENT (8 -> 0.080000), BASIS_POINTS (800 -> 0.080000), or FRACTION (0.08 -> 0.080000)
 * into a canonical 6-decimal fraction string using exact decimal arithmetic.
 */
export function normalizeRateToFraction(input: RateInput): string {
  const str = typeof input.value === 'number' ? String(input.value) : input.value;
  if (typeof input.value === 'number' && !Number.isFinite(input.value)) {
    throw new Error('Rate must be a finite number.');
  }

  let scaled6: bigint;
  if (input.kind === 'FRACTION') {
    scaled6 = parseDecimalToScaled(str, 0);
  } else if (input.kind === 'PERCENT') {
    scaled6 = parseDecimalToScaled(str, 2);
  } else if (input.kind === 'BASIS_POINTS') {
    scaled6 = parseDecimalToScaled(str, 4);
  } else {
    throw new Error(`Unsupported rate kind: ${String(input.kind)}`);
  }

  if (scaled6 < 0n || scaled6 > 1_000_000n) {
    throw new Error(`Normalized rate fraction out of [0, 1] bounds: ${scaled6.toString()}`);
  }

  const intPart = scaled6 / 1_000_000n;
  const fracPart = (scaled6 % 1_000_000n).toString().padStart(6, '0');
  return `${intPart.toString()}.${fracPart}`;
}

/**
 * Exact BigInt rounding for non-negative numerator / positive denominator.
 */
export function applyAgreedRounding(
  numerator: bigint,
  denominator: bigint,
  mode: RoundingMode,
): bigint {
  if (denominator <= 0n) {
    throw new Error('Denominator must be positive.');
  }
  if (numerator < 0n) {
    throw new Error('applyAgreedRounding expects non-negative numerator.');
  }
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n) return quotient;

  const twiceRem = remainder * 2n;
  switch (mode) {
    case 'FLOOR':
      return quotient;
    case 'CEIL':
      return quotient + 1n;
    case 'HALF_UP':
      return twiceRem >= denominator ? quotient + 1n : quotient;
    case 'HALF_EVEN': {
      if (twiceRem > denominator) return quotient + 1n;
      if (twiceRem < denominator) return quotient;
      return quotient % 2n === 0n ? quotient : quotient + 1n;
    }
  }
}

/**
 * Exact commission calculation in INR paise using BigInt decimal arithmetic.
 * Never uses binary floating-point arithmetic.
 */
export function calculateCommissionMinor(
  eligibleBaseMinor: number | bigint,
  rateFraction: string,
  roundingMode: RoundingMode = 'HALF_UP',
): number {
  const base = assertSafeMinorAmount(eligibleBaseMinor, false);
  const scaledRate = parseDecimalToScaled(rateFraction, 0);
  if (scaledRate < 0n || scaledRate > 1_000_000n) {
    throw new Error(`Rate fraction out of [0, 1] bounds: ${rateFraction}`);
  }
  const rounded = applyAgreedRounding(base * scaledRate, 1_000_000n, roundingMode);
  const safe = assertSafeMinorAmount(rounded, false);
  return Number(safe);
}

/**
 * Protects untrusted text cells in CSV exports from spreadsheet formula injection.
 */
export function sanitizeCsvTextCell(value: string | null | undefined): string {
  const raw = value ?? '';
  const neutralized = /^(?:[\t\r\n]|\s*[=+\-@])/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/**
 * Preserves trusted signed integer numeric values (including negative credits) in CSV exports.
 */
export function formatCsvNumericCell(value: number): string {
  if (!Number.isFinite(value) || !Number.isSafeInteger(value)) {
    throw new Error(`Unsafe numeric CSV cell: ${String(value)}`);
  }
  return String(value);
}

export interface CreatePlanDraftDto {
  planCode: string;
  mode: CommercialMode;
  currency: 'INR';
  entitlements: Record<string, unknown>;
  calculationRules: {
    rateFraction?: string;
    subscriptionMinor?: number;
    eligibleItems?: string[];
    includeExtras?: boolean;
    includeRestaurantMeals?: boolean;
    isExplicitZeroTrial?: boolean;
  };
  billingPeriodRules: {
    billingTimezone: string;
    periodAnchorDay?: number;
    periodType: 'MONTHLY_ANCHOR' | 'EXPLICIT_WINDOW' | 'PER_COMPLETION';
    dueDaysAfterPeriod?: number;
    prorationPolicy?: 'NONE' | 'BLOCK_UNSUPPORTED';
  };
  roundingRules: RoundingRule;
  taxRules: {
    taxTreatment: 'TAXABLE' | 'EXEMPT' | 'ZERO_RATED' | 'UNCONFIGURED';
    taxRateFraction?: string;
  };
}

export interface AcceptAgreementDto {
  planVersionId: string;
  effectiveStartIso: string;
  effectiveEndIso?: string | null;
  acceptanceMethod: 'PROVIDER_PORTAL' | 'OFFLINE_SIGNED_DOCUMENT';
  acceptanceEvidenceRef: string;
  termsVersion: string;
  rateFraction?: string | null;
  subscriptionMinor?: number | null;
  graceDays?: number | null;
  pauseNewRequestsWhenOverdue?: boolean;
}

export interface RunSubscriptionBillingDto {
  providerId?: string;
  periodKey: string;
  periodStartIso: string;
  periodEndIso: string;
}

export interface IssueInvoiceDto {
  expectedVersion: number;
  dueDate?: string;
}

export interface RecordReceiptDto {
  providerId: string;
  paymentSource: PaymentSource;
  externalReference: string;
  currency: 'INR';
  amountMinor: number;
  receivedAtIso: string;
  evidenceObjectKey?: string;
}

export interface AllocateReceiptDto {
  allocations: Array<{
    invoiceId: string;
    allocatedMinor: number;
  }>;
  reason?: string;
}

export interface ReverseAllocationDto {
  reason: string;
}

export interface RequestAdjustmentDto {
  providerId: string;
  invoiceId?: string;
  originalEntryId?: string;
  ticketId?: string;
  adjustmentType: 'DEBIT_ADJUSTMENT' | 'CREDIT_ADJUSTMENT' | 'REVERSAL';
  currency: 'INR';
  amountMinor: number;
  reason: string;
}

export interface OpenBillingDisputeDto {
  invoiceId: string;
  entryId?: string;
  reason: string;
}
