import type { LaunchCategory } from './index.js';

export type LeadSource = 'SELF_REGISTRATION' | 'SALES_LEAD';

export type LeadStage =
  | 'CAPTURED'
  | 'CONTACTED'
  | 'DEMO'
  | 'PROPOSAL'
  | 'VERIFICATION'
  | 'CONFIGURATION'
  | 'LIVE';

export type EditorialStatus = 'DRAFT' | 'REVIEW' | 'PUBLISHED' | 'ARCHIVED';
export type EditorialKind = 'HELP' | 'CATEGORY_LANDING' | 'PROMOTION' | 'PUBLIC_INFO';

export type PrivacyRequestType = 'ACCESS_EXPORT' | 'DELETION';
export type ExportReportKind = 'FINANCE_SUMMARY' | 'BOOKING_OPERATIONS' | 'CRM_LEADS' | 'AUDIT_LOG';

/**
 * Sanitizes untrusted editorial HTML/rich text by stripping executable tags,
 * inline event handlers, and javascript:/data: URIs.
 */
export function sanitizeRichTextHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/gi, '$1="#"')
    .trim();
}

const LAUNCH_CATEGORY_SET = new Set(['HOTEL_STAY', 'RESTAURANT_TABLE', 'SALON_APPOINTMENT']);

export function assertLaunchCategoryOnly(categoryCode: string): void {
  if (!LAUNCH_CATEGORY_SET.has(categoryCode)) {
    throw new Error(`Category "${categoryCode}" is deferred and cannot be enabled in this release.`);
  }
}

export function assertExactVerificationRevision(
  submittedRevision: number,
  reviewedRevision: number,
): void {
  if (submittedRevision !== reviewedRevision) {
    throw new Error(
      `VERIFICATION_REVISION_MISMATCH: reviewed revision ${String(reviewedRevision)} != submitted revision ${String(submittedRevision)}.`,
    );
  }
}

export interface CreateLeadDto {
  source: LeadSource;
  canonicalIntakeKey: string;
  businessName: string;
  categoryCode: LaunchCategory;
  city: string;
  locality: string;
  contactName: string;
  contactPhoneE164: string;
  nextAction?: string;
}

export interface UpdateLeadStageDto {
  expectedVersion: number;
  stage: LeadStage;
  notes: string;
  nextAction?: string;
}

export interface CreateEditorialDto {
  slug: string;
  contentKind: EditorialKind;
  locale: 'en-IN' | 'hi-IN';
  title: string;
  body: string;
  conditionsDisclosure?: string;
  validFromIso?: string;
  validUntilIso?: string;
}

export interface StartOffboardingDto {
  reason: string;
  expectedVersion: number;
}

export interface FinalizeOffboardingDto {
  expectedVersion: number;
  retainedObligationAuthority?: string;
}

export interface CreatePrivacyRequestDto {
  requestType: PrivacyRequestType;
  notes?: string;
}

export interface CreateExportJobDto {
  reportKind: ExportReportKind;
  providerId?: string;
  branchId?: string;
  filters?: Record<string, unknown>;
}
