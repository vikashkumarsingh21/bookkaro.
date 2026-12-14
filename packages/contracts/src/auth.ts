import type { LaunchCategory } from './index.js';

export type PlatformRole =
  | 'SALES_ONBOARDING'
  | 'VERIFICATION_ADMIN'
  | 'SUPPORT_AGENT'
  | 'FINANCE_ADMIN'
  | 'SUPER_ADMIN';

export type ProviderRole = 'PROVIDER_OWNER' | 'BRANCH_MANAGER' | 'SERVICE_STAFF';

export type AppRole = 'CUSTOMER' | ProviderRole | PlatformRole;

export type PermissionAction =
  | 'PROFILE_READ_OWN'
  | 'PROFILE_UPDATE_OWN'
  | 'PROVIDER_DRAFT_CREATE'
  | 'PROVIDER_READ'
  | 'PROVIDER_UPDATE'
  | 'BRANCH_CREATE'
  | 'BRANCH_READ'
  | 'BRANCH_UPDATE'
  | 'MEMBERSHIP_LIST'
  | 'MEMBERSHIP_REVOKE'
  | 'INVITATION_CREATE'
  | 'INVITATION_REVOKE'
  | 'INVITATION_ACCEPT'
  | 'DOCUMENT_UPLOAD'
  | 'DOCUMENT_DOWNLOAD'
  | 'DOCUMENT_REVIEW'
  | 'CATALOGUE_MANAGE'
  | 'VERIFICATION_SUBMIT'
  | 'PUBLICATION_MANAGE'
  | 'BOOKING_READ'
  | 'BOOKING_DECIDE'
  | 'MANUAL_BLOCK_MANAGE'
  | 'TICKET_CREATE'
  | 'TICKET_REVIEW'
  | 'SUPPORT_INTERNAL_NOTE'
  | 'NOTIFICATIONS_OPS'
  | 'REVIEW_MODERATE'
  | 'TRUST_SUSPEND_REINSTATE'
  | 'COMMERCIAL_PLAN_MANAGE'
  | 'AGREEMENT_ACCEPT'
  | 'AGREEMENT_ACTIVATE'
  | 'FINANCE_BILLING_RUN'
  | 'INVOICE_READ'
  | 'INVOICE_MANAGE'
  | 'INVOICE_ISSUE'
  | 'RECEIPT_RECONCILE'
  | 'ADJUSTMENT_REQUEST'
  | 'ADJUSTMENT_APPROVE_POST'
  | 'FINANCE_REPORT_READ'
  | 'BILLING_DISPUTE_CREATE'
  | 'CRM_LEAD_READ'
  | 'CRM_LEAD_WRITE'
  | 'CRM_LEAD_CONVERT'
  | 'CONTENT_MANAGE'
  | 'CONTENT_PUBLISH'
  | 'CONFIG_MANAGE'
  | 'PROVIDER_OFFBOARD'
  | 'EXPORT_CREATE'
  | 'EXPORT_DOWNLOAD'
  | 'ANALYTICS_READ'
  | 'AUDIT_READ'
  | 'ADMIN_OVERRIDE';

export interface ScopedMembership {
  id: string;
  providerId: string;
  branchId: string | null;
  role: ProviderRole;
  status: 'ACTIVE' | 'REVOKED';
}

export interface AuthenticatedPrincipal {
  userId: string;
  phoneE164: string | null;
  email: string | null;
  phoneVerified: boolean;
  aal: 'aal1' | 'aal2';
  tokenIssuedAtSec: number;
  accountStatus: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  platformRoles: PlatformRole[];
  memberships: ScopedMembership[];
}

export interface UpdateProfileDto {
  displayName?: string;
  locale?: 'en-IN' | 'hi-IN';
  contactPreferences?: {
    marketingOptIn?: boolean;
    transactionalSms?: boolean;
  };
}

export interface CreateProviderDraftDto {
  legalName: string;
  displayName: string;
  primaryCategory: LaunchCategory;
}

export interface UpdateProviderDto {
  displayName?: string;
}

export interface CreateBranchDto {
  branchName: string;
  city: string;
  locality: string;
  address: {
    line1: string;
    pinCode: string;
  };
  latitude?: number;
  longitude?: number;
  timezone?: string;
  publicContactPhone?: string;
}

export interface CreateInvitationDto {
  branchId: string;
  role: 'BRANCH_MANAGER' | 'SERVICE_STAFF';
  intendedPhoneE164?: string;
  intendedEmail?: string;
}

export interface AcceptInvitationDto {
  token: string;
}

export type DocumentPurpose =
  | 'BUSINESS_REGISTRATION'
  | 'TAX_PROOF'
  | 'CATEGORY_LICENCE'
  | 'ADDRESS_PROOF';

export interface CreateDocumentUploadIntentDto {
  branchId?: string | null;
  documentPurpose: DocumentPurpose;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  byteSize: number;
}

export interface CompleteDocumentUploadDto {
  sha256Hex: string;
  /** First 16 bytes base64-encoded for server-side magic-byte signature verification */
  headerBytesBase64: string;
}

export interface ApiErrorEnvelope {
  code:
    | 'AUTHENTICATION_REQUIRED'
    | 'PHONE_VERIFICATION_REQUIRED'
    | 'MFA_REQUIRED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'VALIDATION_FAILED'
    | 'VERSION_CONFLICT'
    | 'STATE_CONFLICT'
    | 'RATE_LIMITED'
    | 'TEMPORARILY_UNAVAILABLE';
  message: string;
  correlationId: string;
  fieldErrors?: Record<string, string>;
}
