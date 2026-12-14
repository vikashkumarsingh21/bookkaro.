import type {
  CreateHotelRatePlanDto,
  CreateHotelRoomTypeDto,
  CreateRestaurantSessionDto,
  CreateRestaurantTableDto,
  CreateSalonServiceDto,
  HotelPricingPreviewResult,
  PublicationReadinessReport,
} from '@bookkaro/contracts';

export const MIN_RADIUS_KM = 1;
export const MAX_RADIUS_KM = 100;
export const DEFAULT_RADIUS_KM = 5;

export function validateRadiusKm(rawRadius?: number): number {
  if (rawRadius === undefined) return DEFAULT_RADIUS_KM;
  if (!Number.isFinite(rawRadius) || rawRadius < MIN_RADIUS_KM || rawRadius > MAX_RADIUS_KM) {
    throw new Error(`Radius must be between ${MIN_RADIUS_KM} km and ${MAX_RADIUS_KM} km.`);
  }
  return rawRadius;
}

/**
 * Exact decimal conversion from user-entered rupees string (e.g. "1500.50") to integer paise.
 * Never uses floating-point multiplication.
 */
export function parseRupeesToPaise(rupeesInput: string): number {
  const trimmed = rupeesInput.trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid INR amount: "${rupeesInput}"`);
  }
  const whole = Number.parseInt(match[1]!, 10);
  const frac = (match[2] ?? '').padEnd(2, '0');
  const paise = Number.parseInt(frac, 10);
  return whole * 100 + paise;
}

/**
 * Enumerates local calendar dates in [checkInDate, checkOutDate) without UTC midnight drift.
 */
export function enumerateStayDates(checkInDate: string, checkOutDate: string): string[] {
  const inMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(checkInDate);
  const outMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(checkOutDate);
  if (!inMatch || !outMatch) {
    throw new Error('Dates must use YYYY-MM-DD local calendar format.');
  }

  let cursor = Date.UTC(Number(inMatch[1]), Number(inMatch[2]) - 1, Number(inMatch[3]));
  const end = Date.UTC(Number(outMatch[1]), Number(outMatch[2]) - 1, Number(outMatch[3]));
  if (
    new Date(cursor).toISOString().slice(0, 10) !== checkInDate ||
    new Date(end).toISOString().slice(0, 10) !== checkOutDate
  )
    throw new Error('Choose real calendar dates.');
  if ((end - cursor) / 86400000 > 366) throw new Error('A stay must fit within one year.');
  if (end <= cursor) {
    throw new Error('Check-out date must be after check-in date.');
  }

  const dates: string[] = [];
  while (cursor < end) {
    const d = new Date(cursor);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    dates.push(`${yyyy}-${mm}-${dd}`);
    cursor += 24 * 60 * 60 * 1000;
  }
  return dates;
}

export function validateHotelRoomTypeInput(dto: CreateHotelRoomTypeDto): void {
  if (!dto.name?.trim()) throw new Error('Room type name is required.');
  if (!dto.bedConfig?.trim()) throw new Error('Bed configuration is required.');
  if (!Number.isInteger(dto.maxAdults) || dto.maxAdults < 1) {
    throw new Error('maxAdults must be at least 1.');
  }
  if (
    dto.maxChildren !== undefined &&
    (!Number.isInteger(dto.maxChildren) || dto.maxChildren < 0)
  ) {
    throw new Error('maxChildren must be 0 or greater.');
  }
  if (!dto.policyVersionId?.trim()) {
    throw new Error('policyVersionId is required.');
  }
}

export function validateHotelRatePlanInput(dto: CreateHotelRatePlanDto): void {
  if (!Number.isInteger(dto.nightlyRateMinor) || dto.nightlyRateMinor < 0) {
    throw new Error('nightlyRateMinor must be a non-negative integer.');
  }
  if (!dto.taxDisclosureJson?.taxLabel?.trim() || !dto.taxDisclosureJson?.rateDisclosure?.trim()) {
    throw new Error('Explicit tax disclosure (taxLabel and rateDisclosure) is required.');
  }
  if (!dto.checkInTime?.trim() || !dto.checkOutTime?.trim()) {
    throw new Error('checkInTime and checkOutTime are required.');
  }
}

export function computeHotelPricingPreview(params: {
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  roomCount: number;
  ratePlan: {
    id: string;
    nightlyRateMinor: number;
    dateOverrides: Record<string, number>;
    taxDisclosure: string | null;
    status: string;
  } | null;
  policyVersionId: string | null;
}): HotelPricingPreviewResult {
  if (!Number.isInteger(params.roomCount) || params.roomCount < 1) {
    throw new Error('roomCount must be a positive integer.');
  }

  const dates = enumerateStayDates(params.checkInDate, params.checkOutDate);
  const missingItems: string[] = [];

  if (!params.ratePlan || params.ratePlan.status !== 'PUBLISHED') {
    missingItems.push('Published hotel rate plan');
  }
  if (!params.ratePlan?.taxDisclosure) {
    missingItems.push('Configured fee/tax disclosure');
  }
  if (!params.policyVersionId) {
    missingItems.push('Published customer cancellation/policy version');
  }

  if (missingItems.length > 0 || !params.ratePlan) {
    return {
      status: 'INCOMPLETE_CONFIGURATION',
      missingItems,
      roomTypeId: params.roomTypeId,
      roomCount: params.roomCount,
      nights: dates.length,
      nightlyBreakdown: [],
      totalMinor: 0,
      currency: 'INR',
      notice:
        'Incomplete hotel configuration: missing required published rates, tax disclosure, or policy version.',
    };
  }

  const nightlyBreakdown = dates.map((stayDate) => {
    const override = params.ratePlan!.dateOverrides[stayDate];
    const perRoomMinor =
      typeof override === 'number' && Number.isInteger(override) && override >= 0
        ? override
        : params.ratePlan!.nightlyRateMinor;
    return {
      stayDate,
      perRoomMinor,
      subtotalMinor: perRoomMinor * params.roomCount,
    };
  });

  const totalMinor = nightlyBreakdown.reduce((sum, row) => sum + row.subtotalMinor, 0);

  return {
    status: 'COMPLETE',
    roomTypeId: params.roomTypeId,
    roomCount: params.roomCount,
    nights: dates.length,
    nightlyBreakdown,
    totalMinor,
    currency: 'INR',
    ratePlanVersionId: params.ratePlan.id,
    policyVersionId: params.policyVersionId ?? undefined,
    taxDisclosure: params.ratePlan.taxDisclosure ?? undefined,
    notice:
      'Read-only pricing preview only. Does not verify live room availability or reserve inventory.',
  };
}

export function validateRestaurantTableInput(dto: CreateRestaurantTableDto): void {
  if (!dto.tableCode?.trim() || !dto.label?.trim()) {
    throw new Error('tableCode and label are required.');
  }
  if (!Number.isInteger(dto.seatingCapacity) || dto.seatingCapacity < 1) {
    throw new Error('seatingCapacity must be at least 1.');
  }
}

export function validateRestaurantSessionInput(dto: CreateRestaurantSessionDto): void {
  if (!dto.label?.trim()) throw new Error('Session label is required.');
  if (!Number.isInteger(dto.durationMinutes) || dto.durationMinutes <= 0) {
    throw new Error('Reservation durationMinutes must be positive.');
  }
  if (!Number.isInteger(dto.turnoverMinutes) || dto.turnoverMinutes < 0) {
    throw new Error('turnoverMinutes must be nonnegative.');
  }
  if (!Number.isInteger(dto.minPartySize) || dto.minPartySize < 1) {
    throw new Error('minPartySize must be at least 1.');
  }
  if (!Number.isInteger(dto.maxPartySize) || dto.maxPartySize < dto.minPartySize) {
    throw new Error('maxPartySize must be >= minPartySize.');
  }
  if (!dto.crossesMidnight && dto.windowEnd <= dto.windowStart) {
    throw new Error('windowEnd must be after windowStart unless crossesMidnight is true.');
  }
  if (!Array.isArray(dto.eligibleTableIds) || dto.eligibleTableIds.length === 0) {
    throw new Error('At least one eligible physical table must be assigned.');
  }
}

export function validateSalonServiceInput(dto: CreateSalonServiceDto): void {
  if (!dto.name?.trim()) throw new Error('Service name is required.');
  if (!Number.isInteger(dto.durationMinutes) || dto.durationMinutes <= 0) {
    throw new Error('Service durationMinutes must be positive.');
  }
  if (
    dto.bufferBeforeMinutes !== undefined &&
    (!Number.isInteger(dto.bufferBeforeMinutes) || dto.bufferBeforeMinutes < 0)
  ) {
    throw new Error('bufferBeforeMinutes must be nonnegative.');
  }
  if (
    dto.bufferAfterMinutes !== undefined &&
    (!Number.isInteger(dto.bufferAfterMinutes) || dto.bufferAfterMinutes < 0)
  ) {
    throw new Error('bufferAfterMinutes must be nonnegative.');
  }
  if (!Number.isInteger(dto.priceMinor) || dto.priceMinor < 0) {
    throw new Error('priceMinor must be a non-negative integer.');
  }
}

export function evaluatePublicationReadiness(input: {
  providerId: string;
  providerStatus: string;
  checks: PublicationReadinessReport['checks'];
}): PublicationReadinessReport {
  const blockingItems: string[] = [];
  if (!input.checks.supportedLaunchCategory) blockingItems.push('Unsupported or inactive category');
  if (!input.checks.approvedVerification) blockingItems.push('Approved verification case required');
  if (!input.checks.validBranchAddressAndCoords) {
    blockingItems.push('Valid branch address and geographic coordinates required');
  }
  if (!input.checks.publicIdentityAndContact) {
    blockingItems.push('Public business name and branch contact phone required');
  }
  if (!input.checks.configuredCategoryOffering) {
    blockingItems.push('At least one active category offering (room/session/service) required');
  }
  if (!input.checks.categoryInventoryConfigured) {
    blockingItems.push('Category inventory/capacity configuration required');
  }
  if (!input.checks.customerPolicyConfigured) {
    blockingItems.push('Published customer cancellation/no-show policy version required');
  }
  if (!input.checks.commercialSetupComplete) {
    blockingItems.push('Active signed provider commercial agreement required');
  }
  if (!input.checks.notSuspended) {
    blockingItems.push('Provider is suspended or deactivated');
  }

  return {
    providerId: input.providerId,
    providerStatus: input.providerStatus,
    catalogueEligible: blockingItems.length === 0,
    bookingEngineOperational: false,
    blockingItems,
    checks: input.checks,
  };
}
