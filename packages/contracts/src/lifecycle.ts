import type { CategoryBookingRequest } from './index.js';

export type AmendmentStatus =
  | 'PENDING_APPROVAL'
  | 'READY_TO_APPLY'
  | 'APPLIED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'EXPIRED'
  | 'STALE';

export type FulfilmentEventKind =
  | 'HOTEL_ARRIVAL'
  | 'HOTEL_CHECKOUT'
  | 'RESTAURANT_ATTENDANCE'
  | 'RESTAURANT_VISIT_END'
  | 'SALON_COMPLETION_EVIDENCE';

export type SupportIssueType =
  | 'COMPLETION_DISPUTED'
  | 'NO_SHOW_CHALLENGED'
  | 'FINAL_BILL_DISPUTED'
  | 'MISSING_EVIDENCE'
  | 'POLICY_BLOCKED_ACTION'
  | 'EARLY_FULFILMENT_REVIEW';

export interface CancelBookingDto {
  expectedVersion: number;
  reason: string;
}

export interface ProposeAmendmentDto {
  baseBookingVersion: number;
  proposedSelection: CategoryBookingRequest;
  reason?: string;
}

export interface ApproveAmendmentDto {
  expectedAmendmentVersion: number;
  quoteHash: string;
}

export interface ApplyAmendmentDto {
  expectedVersion: number;
  amendmentId: string;
}

export interface RecordFulfilmentDto {
  expectedVersion: number;
  eventKind: FulfilmentEventKind;
  eventTimeIso: string;
  evidenceDocumentId?: string | null;
  notes?: string;
}

export interface SubmitFinalBillDto {
  expectedVersion: number;
  finalAmountMinor: number;
  lineItems: Array<{ label: string; amountMinor: number }>;
  adjustmentReason?: string;
  providerReportedPaidMinor?: number | null;
}

export interface CustomerBillDecisionDto {
  expectedBillVersion: number;
  acknowledgeService: boolean;
  approveChangedAmount: boolean;
}

export interface CompleteBookingDto {
  expectedVersion: number;
  exceptionTicketId?: string | null;
}

export interface NoShowBookingDto {
  expectedVersion: number;
  reason: string;
}

export interface CreateSupportTicketDto {
  bookingId: string;
  issueType: SupportIssueType;
  notes: string;
  evidenceRefs?: string[];
}

export interface ResolveSupportTicketDto {
  expectedVersion: number;
  resolutionCode: string;
  resolutionNotes: string;
}
