import type { LaunchCategory, MoneyMinor, PriceKind } from './index.js';

export interface CreatePolicyVersionDto {
  branchId?: string | null;
  categoryCode: LaunchCategory;
  termsJson: {
    cancellationSummary: string;
    noShowSummary: string;
    arrivalSummary?: string;
  };
  publishImmediately?: boolean;
}

export interface CreateHotelRoomTypeDto {
  name: string;
  description?: string;
  bedConfig: string;
  amenities?: string[];
  maxAdults: number;
  maxChildren?: number;
  policyVersionId: string;
}

export interface CreateHotelRatePlanDto {
  nightlyRateMinor: number;
  dateOverrides?: Record<string, number>;
  stayRestrictions?: { minNights?: number; maxNights?: number };
  taxDisclosureJson: {
    taxLabel: string;
    rateDisclosure: string;
  };
  checkInTime: string;
  checkOutTime: string;
  publishImmediately?: boolean;
}

export interface UpsertHotelNightlyStockDto {
  /** Local calendar dates YYYY-MM-DD */
  dates: string[];
  /** Intended total saleable room quantity (never allocated_units) */
  totalUnits: number;
  expectedVersions?: Record<string, number>;
}

export interface HotelPricingPreviewQuery {
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  roomCount: number;
}

export interface HotelPricingPreviewResult {
  status: 'COMPLETE' | 'INCOMPLETE_CONFIGURATION';
  missingItems?: string[];
  roomTypeId: string;
  roomCount: number;
  nights: number;
  nightlyBreakdown: Array<{ stayDate: string; perRoomMinor: number; subtotalMinor: number }>;
  totalMinor: number;
  currency: 'INR';
  ratePlanVersionId?: string;
  policyVersionId?: string;
  taxDisclosure?: string;
  notice: string;
}

export interface CreateRestaurantTableDto {
  tableCode: string;
  label: string;
  seatingCapacity: number;
  seatingZone?: string;
}

export interface CreateRestaurantSessionDto {
  label: string;
  windowStart: string; // HH:mm
  windowEnd: string; // HH:mm
  crossesMidnight?: boolean;
  durationMinutes: number;
  turnoverMinutes: number;
  minPartySize: number;
  maxPartySize: number;
  reservationChargeMinor?: number;
  minSpendMinor?: number | null;
  eligibleTableIds: string[];
  policyVersionId: string;
}

export interface CreateSalonServiceDto {
  name: string;
  description?: string;
  durationMinutes: number;
  bufferBeforeMinutes?: number;
  bufferAfterMinutes?: number;
  priceMinor: number;
  priceKind: 'FIXED' | 'STARTING_FROM' | 'ESTIMATE';
  policyVersionId: string;
}

export interface CreateSalonStaffDto {
  label: string;
  publicBio?: string;
}

export interface CreateCalendarRuleDto {
  capacityUnitId?: string | null;
  ruleKind: 'WEEKLY_SHIFT' | 'BREAK' | 'DATE_EXCEPTION' | 'CLOSURE' | 'STAFF_LEAVE';
  weeklyLocalRule?: Record<string, unknown>;
  exceptionDate?: string | null;
  localStart?: string | null;
  localEnd?: string | null;
  note?: string;
}

export interface VerificationDecisionDto {
  expectedVersion: number;
  decision: 'APPROVED' | 'REJECTED' | 'RESUBMIT_REQUIRED';
  reason: string;
  verificationScope?: {
    checkedDocuments: string[];
    badgeLabel: string;
  };
  expiresOn?: string | null;
}

export interface PublicationReadinessReport {
  providerId: string;
  providerStatus: string;
  catalogueEligible: boolean;
  bookingEngineOperational: false;
  blockingItems: string[];
  checks: {
    supportedLaunchCategory: boolean;
    approvedVerification: boolean;
    validBranchAddressAndCoords: boolean;
    publicIdentityAndContact: boolean;
    configuredCategoryOffering: boolean;
    categoryInventoryConfigured: boolean;
    customerPolicyConfigured: boolean;
    commercialSetupComplete: boolean;
    notSuspended: boolean;
  };
}

export interface PublicSearchQuery {
  category: LaunchCategory;
  city?: string;
  originLat?: number;
  originLng?: number;
  radiusKm?: number;
  q?: string;
  verifiedOnly?: boolean;
  maxPriceMinor?: number;
  cursor?: string;
  limit?: number;
}

export interface PublicSearchResultItem {
  providerId: string;
  branchId: string;
  providerRef: string;
  businessName: string;
  branchName: string;
  category: LaunchCategory;
  city: string;
  locality: string;
  distanceMeters: number | null;
  originLabel: string;
  verificationScopeLabel: string | null;
  startingPrice: MoneyMinor | null;
  priceKind: PriceKind | null;
  priceBasisLabel: string;
  reviewSummary: {
    count: number;
    label: string;
  };
  availabilityNote: string;
}
