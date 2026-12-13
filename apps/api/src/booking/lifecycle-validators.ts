import type { FulfilmentEventKind, LaunchCategory } from '@bookkaro/contracts';

export interface HotelBucketState {
  roomTypeId: string;
  stayDate: string;
  totalUnits: number;
  currentTotalAllocated: number;
  thisBookingCurrentUnits: number;
  replacementUnits: number;
}

export interface HotelBucketDelta {
  roomTypeId: string;
  stayDate: string;
  delta: number;
  nextAllocated: number;
}

/**
 * Computes net inventory deltas across the union of old and replacement hotel buckets,
 * crediting the booking's own overlapping active allocations.
 */
export function computeHotelNetDeltaPlan(buckets: HotelBucketState[]): HotelBucketDelta[] {
  const sorted = [...buckets].sort((a, b) =>
    a.stayDate === b.stayDate
      ? a.roomTypeId.localeCompare(b.roomTypeId)
      : a.stayDate.localeCompare(b.stayDate),
  );

  return sorted.map((b) => {
    const delta = b.replacementUnits - b.thisBookingCurrentUnits;
    const nextAllocated = b.currentTotalAllocated + delta;
    if (nextAllocated < 0 || nextAllocated > b.totalUnits) {
      throw new Error(
        `Insufficient room stock on ${b.stayDate} (${b.roomTypeId}): needed delta ${delta}, total ${b.totalUnits}, current allocated ${b.currentTotalAllocated}.`,
      );
    }
    return {
      roomTypeId: b.roomTypeId,
      stayDate: b.stayDate,
      delta,
      nextAllocated,
    };
  });
}

export function validateFulfilmentEventOrder(params: {
  category: LaunchCategory;
  existingKinds: FulfilmentEventKind[];
  nextKind: FulfilmentEventKind;
  eventTimeMs: number;
  dbNowMs: number;
}): void {
  if (params.eventTimeMs > params.dbNowMs) {
    throw new Error('Fulfilment event_time cannot be in the future.');
  }

  if (params.category === 'HOTEL_STAY') {
    if (params.nextKind !== 'HOTEL_ARRIVAL' && params.nextKind !== 'HOTEL_CHECKOUT') {
      throw new Error(`Invalid fulfilment event ${params.nextKind} for HOTEL_STAY.`);
    }
    if (
      params.nextKind === 'HOTEL_CHECKOUT' &&
      !params.existingKinds.includes('HOTEL_ARRIVAL')
    ) {
      throw new Error('HOTEL_ARRIVAL must be recorded before HOTEL_CHECKOUT.');
    }
    return;
  }

  if (params.category === 'RESTAURANT_TABLE') {
    if (params.nextKind !== 'RESTAURANT_ATTENDANCE' && params.nextKind !== 'RESTAURANT_VISIT_END') {
      throw new Error(`Invalid fulfilment event ${params.nextKind} for RESTAURANT_TABLE.`);
    }
    if (
      params.nextKind === 'RESTAURANT_VISIT_END' &&
      !params.existingKinds.includes('RESTAURANT_ATTENDANCE')
    ) {
      throw new Error('RESTAURANT_ATTENDANCE must be recorded before RESTAURANT_VISIT_END.');
    }
    return;
  }

  if (params.nextKind !== 'SALON_COMPLETION_EVIDENCE') {
    throw new Error(`Invalid fulfilment event ${params.nextKind} for SALON_APPOINTMENT.`);
  }
}

export function validateCompletionEligibility(params: {
  category: LaunchCategory;
  fulfilmentKinds: FulfilmentEventKind[];
  scheduledServiceEndMs: number;
  dbNowMs: number;
  hasExceptionTicket: boolean;
  originalEstimateMinor: number;
  finalAmountMinor: number | null;
  customerBillApproved: boolean;
  customerAcknowledged: boolean;
}): { ok: true } | { ok: false; code: string; message: string } {
  if (params.category === 'HOTEL_STAY') {
    if (
      !params.fulfilmentKinds.includes('HOTEL_ARRIVAL') ||
      !params.fulfilmentKinds.includes('HOTEL_CHECKOUT')
    ) {
      return {
        ok: false,
        code: 'INSUFFICIENT_COMPLETION_EVIDENCE',
        message: 'Hotel completion requires both actual arrival and checkout evidence.',
      };
    }
  } else if (params.category === 'RESTAURANT_TABLE') {
    if (
      !params.fulfilmentKinds.includes('RESTAURANT_ATTENDANCE') ||
      !params.fulfilmentKinds.includes('RESTAURANT_VISIT_END')
    ) {
      return {
        ok: false,
        code: 'INSUFFICIENT_COMPLETION_EVIDENCE',
        message: 'Restaurant completion requires both attendance and visit-end evidence.',
      };
    }
  } else {
    // SALON_APPOINTMENT: scheduledServiceEndMs excludes cleanup buffer
    if (params.dbNowMs < params.scheduledServiceEndMs && !params.hasExceptionTicket) {
      return {
        ok: false,
        code: 'INSUFFICIENT_COMPLETION_EVIDENCE',
        message: 'Premature salon completion requires an approved early-fulfilment exception.',
      };
    }
    if (!params.customerAcknowledged && !params.hasExceptionTicket) {
      return {
        ok: false,
        code: 'INSUFFICIENT_COMPLETION_EVIDENCE',
        message: 'Salon completion requires customer acknowledgement or an audited exception.',
      };
    }
  }

  if (
    params.finalAmountMinor !== null &&
    params.finalAmountMinor !== params.originalEstimateMinor &&
    !params.customerBillApproved &&
    !params.hasExceptionTicket
  ) {
    return {
      ok: false,
      code: 'FINAL_BILL_APPROVAL_REQUIRED',
      message: 'Changed payable amount requires explicit customer bill approval or dispute exception.',
    };
  }

  return { ok: true };
}

export function validateNoShowEligibility(params: {
  category: LaunchCategory;
  fulfilmentKinds: FulfilmentEventKind[];
  startsAtMs: number;
  dbNowMs: number;
  configuredGraceMinutes: number | null;
}): { ok: true } | { ok: false; code: string; message: string } {
  if (params.fulfilmentKinds.length > 0) {
    return {
      ok: false,
      code: 'INVALID_TRANSITION',
      message: 'Cannot mark no-show when attendance or fulfilment evidence has been recorded.',
    };
  }

  if (params.configuredGraceMinutes === null || params.configuredGraceMinutes < 0) {
    return {
      ok: false,
      code: 'MISSING_POLICY_CONFIGURATION',
      message: `Category no-show grace/cutoff policy is not configured for ${params.category}.`,
    };
  }

  const cutoffMs = params.startsAtMs + params.configuredGraceMinutes * 60 * 1000;
  if (params.dbNowMs < cutoffMs) {
    return {
      ok: false,
      code: 'NO_SHOW_TOO_EARLY',
      message: `Cannot mark no-show before configured ${params.category} cutoff (${params.configuredGraceMinutes} min).`,
    };
  }

  return { ok: true };
}
