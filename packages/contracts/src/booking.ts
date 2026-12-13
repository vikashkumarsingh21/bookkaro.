import type { CategoryBookingRequest, LaunchCategory, MoneyMinor } from './index.js';

export type Milestone4BookingState = 'REQUESTED' | 'CONFIRMED' | 'DECLINED' | 'EXPIRED';

export interface CreateBookingCommandDto {
  providerId: string;
  branchId: string;
  selection: CategoryBookingRequest;
  reviewedVersions: {
    policyVersionId: string;
    categoryFormVersion: number;
    ratePlanVersionId?: string;
    expectedTotalMinor?: number;
  };
  acknowledgedPolicyVersionId: string;
}

export interface BookingDecisionCommandDto {
  expectedVersion: number;
  reason?: string;
}

export type CreateManualBlockDto =
  | {
      category: 'HOTEL_STAY';
      roomTypeId: string;
      checkInDate: string;
      checkOutDate: string;
      units: number;
      reason: string;
    }
  | {
      category: 'RESTAURANT_TABLE' | 'SALON_APPOINTMENT';
      capacityUnitId: string;
      startsAtIso: string;
      endsAtIso: string;
      reason: string;
    };

export interface BookingSummaryDto {
  id: string;
  bookingRef: string;
  providerId: string;
  branchId: string;
  category: LaunchCategory;
  state: Milestone4BookingState;
  version: number;
  capacityReserved: boolean;
  startsAtUtc: string;
  endsAtUtc: string;
  responseDeadlineUtc: string;
  branchTimezone: string;
  estimate: MoneyMinor | null;
  paymentMode: 'PAY_AT_PROVIDER';
  selection: Record<string, unknown>;
}

export interface BranchAvailabilityResponse {
  branchId: string;
  category: LaunchCategory;
  branchTimezone: string;
  availabilityAsOfUtc: string;
  advisoryOnly: true;
  available: boolean;
  reason?: string;
  options: Array<{
    id: string;
    label: string;
    remainingUnits?: number;
    candidateTimes?: string[];
  }>;
}
