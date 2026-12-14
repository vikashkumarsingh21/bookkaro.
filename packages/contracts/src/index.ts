export const DEFAULT_PLANNING_CITY = 'Patna, Bihar' as const;
export const DEFAULT_TIMEZONE = 'Asia/Kolkata' as const;

export * from './auth.js';
export * from './catalogue.js';
export * from './booking.js';
export * from './lifecycle.js';
export * from './trust-comm.js';
export * from './commercial.js';
export * from './admin-ops.js';

export type BookingState =
  | 'REQUESTED'
  | 'CONFIRMED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'NO_SHOW';

/**
 * Launch categories for Milestone 1.
 * Vehicle care, healthcare, cabs, events, and home services are outside this milestone.
 */
export type LaunchCategory = 'HOTEL_STAY' | 'RESTAURANT_TABLE' | 'SALON_APPOINTMENT';

export type PriceKind = 'FIXED' | 'PER_NIGHT' | 'STARTING_FROM' | 'MIN_SPEND' | 'ESTIMATE';

export interface MoneyMinor {
  currency: 'INR';
  /** Integer minor units (paise). Never use floating-point for financial totals. */
  amountMinor: number;
}

export interface ServiceStatusReport {
  service: string;
  version: string;
  environment: string;
  status: 'ok' | 'degraded';
  timestampUtc: string;
  capabilities: {
    databaseConfigured: boolean;
    authConfigured: boolean;
    bookingEngineOperational: boolean;
    outboxWorkerOperational: boolean;
  };
  note: string;
}

export interface BusinessPhoto {
  src: string;
  alt: string;
  isIllustrative: true;
}

export interface HotelRoomOffering {
  id: string;
  name: string;
  maxAdults: number;
  maxChildren: number;
  bedConfig: string;
  nightlyRate: MoneyMinor;
  availableForDemo: boolean;
}

export interface RestaurantSessionOffering {
  id: string;
  label: string;
  timeWindow: string;
  seatingOptions: string[];
  reservationCharge: MoneyMinor;
  minSpendNote: string;
  availableForDemo: boolean;
}

export interface SalonServiceOffering {
  id: string;
  name: string;
  durationMinutes: number;
  price: MoneyMinor;
  priceKind: 'FIXED' | 'STARTING_FROM';
  eligibleStaff: string[];
  availableForDemo: boolean;
}

export interface DemoBusinessBase {
  id: string;
  slug: string;
  isDemo: true;
  category: LaunchCategory;
  categoryLabel: string;
  name: string;
  branchName: string;
  locality: string;
  city: string;
  addressLine: string;
  publicContactPhone: string;
  distanceFromOriginKm: number;
  originCity: string;
  shortDescription: string;
  facilities: string[];
  priceSummary: MoneyMinor;
  priceKind: PriceKind;
  priceBasisLabel: string;
  cancellationTerms: string;
  bookingTerms: string;
  verificationScopeNote: string;
  photos: BusinessPhoto[];
}

export interface DemoHotelBusiness extends DemoBusinessBase {
  category: 'HOTEL_STAY';
  checkInTime: string;
  checkOutTime: string;
  taxDisclosure: string;
  roomTypes: HotelRoomOffering[];
}

export interface DemoRestaurantBusiness extends DemoBusinessBase {
  category: 'RESTAURANT_TABLE';
  cuisineSummary: string;
  arrivalGraceMinutes: number;
  sessions: RestaurantSessionOffering[];
}

export interface DemoSalonBusiness extends DemoBusinessBase {
  category: 'SALON_APPOINTMENT';
  openingHours: string;
  services: SalonServiceOffering[];
}

export type DemoBusiness = DemoHotelBusiness | DemoRestaurantBusiness | DemoSalonBusiness;

/**
 * Discriminated category request payloads (no personal data in URLs).
 */
export type CategoryBookingRequest =
  | {
      category: 'HOTEL_STAY';
      businessSlug: string;
      destination: string;
      checkInDate: string; // YYYY-MM-DD local calendar date
      checkOutDate: string; // YYYY-MM-DD local calendar date
      roomTypeId: string;
      roomCount: number;
      adults: number;
      children: number;
    }
  | {
      category: 'RESTAURANT_TABLE';
      businessSlug: string;
      destination: string;
      reservationDate: string; // YYYY-MM-DD
      sessionId: string;
      partySize: number;
      seatingPreference: string;
    }
  | {
      category: 'SALON_APPOINTMENT';
      businessSlug: string;
      destination: string;
      serviceId: string;
      appointmentDate: string; // YYYY-MM-DD
      appointmentTime: string; // HH:mm
      staffPreference: string;
    };

export interface DemoRequestReceipt {
  demoReference: string;
  isDemo: true;
  status: 'REQUESTED';
  statusLabel: 'Requested — awaiting provider confirmation';
  category: LaunchCategory;
  businessName: string;
  branchName: string;
  summaryLines: string[];
  estimatedTotal: MoneyMinor;
  priceBasisNote: string;
  paymentMode: 'PAY_AT_PROVIDER';
  submittedAtIso: string;
  notice: string;
}

export interface DemoBookingHistoryItem {
  demoReference: string;
  isDemo: true;
  category: LaunchCategory;
  businessName: string;
  locality: string;
  scheduleSummary: string;
  amount: MoneyMinor;
  status: 'REQUESTED' | 'CONFIRMED' | 'COMPLETED';
  statusLabel: string;
}

export interface DemoProviderPreviewScope {
  providerId: string;
  businessName: string;
  branchName: string;
  category: LaunchCategory;
  pendingRequests: Array<{
    demoReference: string;
    category: LaunchCategory;
    customerLabel: string;
    summary: string;
    deadlineLabel: string;
    status: 'REQUESTED' | 'CONFIRMED';
  }>;
  inventorySummaryTitle: string;
  inventoryRows: Array<{
    label: string;
    detail: string;
    statusLabel: string;
  }>;
}

export interface DemoAdminOnboardingItem {
  id: string;
  businessName: string;
  city: string;
  category: LaunchCategory;
  stage: 'LEAD' | 'VERIFICATION_REVIEW' | 'CONFIGURING' | 'READY_FOR_REVIEW';
  readinessLabel: string;
  documentStatus: string;
  isPublished: false;
}

/**
 * Formats integer paise into a human-readable INR string without floating-point drift.
 */
export function formatInrFromPaise(amountMinor: number): string {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError(`Expected non-negative integer paise, received: ${amountMinor}`);
  }
  const rupees = Math.floor(amountMinor / 100);
  const paise = amountMinor % 100;
  const formattedRupees = rupees.toLocaleString('en-IN');
  return paise === 0
    ? `INR ${formattedRupees}`
    : `INR ${formattedRupees}.${String(paise).padStart(2, '0')}`;
}

export function calculateHotelNights(checkInDate: string, checkOutDate: string): number {
  const inMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(checkInDate);
  const outMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(checkOutDate);
  if (!inMatch || !outMatch) return 0;

  const startUtc = Date.UTC(Number(inMatch[1]), Number(inMatch[2]) - 1, Number(inMatch[3]));
  const endUtc = Date.UTC(Number(outMatch[1]), Number(outMatch[2]) - 1, Number(outMatch[3]));
  const diffDays = Math.round((endUtc - startUtc) / (1000 * 60 * 60 * 24));
  return diffDays > 0 ? diffDays : 0;
}

export * from './live-offer.js';
