import {
  assertSafeMinorAmount,
  calculateCommissionMinor,
  type CommercialMode,
  type LaunchCategory,
  type RoundingMode,
} from '@bookkaro/contracts';

export interface CompletionBillingInput {
  bookingId: string;
  providerId: string;
  categoryCode: LaunchCategory;
  bookingState: string;
  completionVersion: number | null;
  finalBillVersion: number | null;
  expectedFinalBillVersion: number | null;
  fulfilmentEvidenceVerified: boolean;
  agreementSnapshot: {
    agreementId?: string;
    planVersionId?: string;
    mode?: CommercialMode;
    rateFraction?: string | null;
    roundingMode?: RoundingMode;
    includeExtras?: boolean;
    includeRestaurantMeals?: boolean;
  };
  billComponents: {
    stayChargeMinor?: number;
    approvedExtrasMinor?: number;
    reservationChargeMinor?: number;
    approvedMealBillMinor?: number;
    serviceChargeMinor?: number;
    approvedAddOnsMinor?: number;
    approvedDiscountMinor?: number;
  };
}

export type CompletionBillingResult =
  | {
      classification: 'INELIGIBLE_STATE';
      reason: string;
    }
  | {
      classification: 'INELIGIBLE_SUBSCRIPTION';
      agreementId: string;
      planVersionId: string;
      reason: string;
    }
  | {
      classification: 'BLOCKED_EXCEPTION';
      exceptionCode: string;
      details: string;
    }
  | {
      classification: 'ACCRUED';
      agreementId: string;
      planVersionId: string;
      eligibleBaseMinor: number;
      rateFraction: string;
      roundingMode: RoundingMode;
      commissionMinor: number;
      componentBreakdown: Record<string, number>;
    };

/**
 * Evaluates a completed booking strictly against its request-time agreement snapshot.
 * Mode changes after booking request creation never alter historical booking billing mode.
 */
export function evaluateCompletionBillingEligibility(
  input: CompletionBillingInput,
): CompletionBillingResult {
  if (input.bookingState !== 'COMPLETED') {
    return {
      classification: 'INELIGIBLE_STATE',
      reason: `Booking state ${input.bookingState} does not generate completed-service commission.`,
    };
  }

  const snap = input.agreementSnapshot;
  if (!snap.agreementId || !snap.planVersionId || !snap.mode) {
    return {
      classification: 'BLOCKED_EXCEPTION',
      exceptionCode: 'MISSING_AGREEMENT_SNAPSHOT',
      details: 'Booking is missing an immutable request-time commercial agreement snapshot.',
    };
  }

  if (snap.mode === 'SUBSCRIPTION') {
    return {
      classification: 'INELIGIBLE_SUBSCRIPTION',
      agreementId: snap.agreementId,
      planVersionId: snap.planVersionId,
      reason: 'Booked under SUBSCRIPTION agreement; no per-booking commission applies.',
    };
  }

  if (!input.fulfilmentEvidenceVerified || input.completionVersion === null) {
    return {
      classification: 'BLOCKED_EXCEPTION',
      exceptionCode: 'UNVERIFIED_COMPLETION_EVIDENCE',
      details: 'Completion event lacks verified fulfilment evidence or completion version.',
    };
  }

  if (
    input.expectedFinalBillVersion !== null &&
    input.finalBillVersion !== input.expectedFinalBillVersion
  ) {
    return {
      classification: 'BLOCKED_EXCEPTION',
      exceptionCode: 'FINAL_BILL_VERSION_MISMATCH',
      details: `Expected final bill version ${String(input.expectedFinalBillVersion)}, got ${String(input.finalBillVersion)}.`,
    };
  }

  if (!snap.rateFraction) {
    return {
      classification: 'BLOCKED_EXCEPTION',
      exceptionCode: 'MISSING_COMMISSION_RATE',
      details: 'Commission agreement snapshot is missing rateFraction.',
    };
  }

  const roundingMode: RoundingMode = snap.roundingMode ?? 'HALF_UP';
  const discount = Number(assertSafeMinorAmount(input.billComponents.approvedDiscountMinor ?? 0));
  let base = 0;
  let breakdown: Record<string, number> = {};

  if (input.categoryCode === 'HOTEL_STAY') {
    const stay = Number(assertSafeMinorAmount(input.billComponents.stayChargeMinor ?? 0));
    const extras = snap.includeExtras
      ? Number(assertSafeMinorAmount(input.billComponents.approvedExtrasMinor ?? 0))
      : 0;
    base = Math.max(0, stay + extras - discount);
    breakdown = {
      stayChargeMinor: stay,
      approvedExtrasMinor: extras,
      approvedDiscountMinor: discount,
    };
  } else if (input.categoryCode === 'RESTAURANT_TABLE') {
    const reservation = Number(
      assertSafeMinorAmount(input.billComponents.reservationChargeMinor ?? 0),
    );
    // Meal / POS bills are excluded unless explicitly authorized by the agreement.
    const meals = snap.includeRestaurantMeals
      ? Number(assertSafeMinorAmount(input.billComponents.approvedMealBillMinor ?? 0))
      : 0;
    base = Math.max(0, reservation + meals - discount);
    breakdown = {
      reservationChargeMinor: reservation,
      approvedMealBillMinor: meals,
      approvedDiscountMinor: discount,
    };
  } else if (input.categoryCode === 'SALON_APPOINTMENT') {
    const service = Number(assertSafeMinorAmount(input.billComponents.serviceChargeMinor ?? 0));
    const addOns = snap.includeExtras
      ? Number(assertSafeMinorAmount(input.billComponents.approvedAddOnsMinor ?? 0))
      : 0;
    base = Math.max(0, service + addOns - discount);
    breakdown = {
      serviceChargeMinor: service,
      approvedAddOnsMinor: addOns,
      approvedDiscountMinor: discount,
    };
  }

  const commissionMinor = calculateCommissionMinor(base, snap.rateFraction, roundingMode);

  return {
    classification: 'ACCRUED',
    agreementId: snap.agreementId,
    planVersionId: snap.planVersionId,
    eligibleBaseMinor: base,
    rateFraction: snap.rateFraction,
    roundingMode,
    commissionMinor,
    componentBreakdown: breakdown,
  };
}

export interface InvoiceBalanceSummary {
  subtotalMinor: number;
  taxMinor: number;
  debitAdjustmentMinor: number;
  creditAdjustmentMinor: number;
  allocatedReceiptMinor: number;
  remainingBalanceMinor: number;
  overpaymentMinor: number;
}

/**
 * Computes authoritative invoice balance from immutable entries and net allocations.
 * Never masks overpayments with Math.max(0, balance).
 */
export function computeInvoiceBalanceSummary(params: {
  subtotalMinor: number;
  taxMinor: number;
  debitAdjustmentMinor: number;
  creditAdjustmentMinor: number;
  allocatedReceiptMinor: number;
}): InvoiceBalanceSummary {
  const remaining =
    params.subtotalMinor +
    params.taxMinor +
    params.debitAdjustmentMinor -
    params.creditAdjustmentMinor -
    params.allocatedReceiptMinor;

  return {
    ...params,
    remainingBalanceMinor: remaining,
    overpaymentMinor: remaining < 0 ? -remaining : 0,
  };
}
