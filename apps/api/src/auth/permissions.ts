import type { AuthenticatedPrincipal, PermissionAction, PlatformRole } from '@bookkaro/contracts';

export interface AuthorizationScope {
  providerId?: string;
  branchId?: string | null;
  targetUserId?: string;
}

export type AuthorizationDecision =
  | { allowed: true; matchedRole: string }
  | { allowed: false; reason: 'ACCOUNT_INACTIVE' | 'MFA_REQUIRED' | 'FORBIDDEN' };

const PRIVILEGED_PLATFORM_ACTIONS = new Set<PermissionAction>([
  'ANALYTICS_READ',
  'EXPORT_CREATE',
  'EXPORT_DOWNLOAD',
  'DOCUMENT_DOWNLOAD',
  'DOCUMENT_REVIEW',
  'PUBLICATION_MANAGE',
  'TICKET_REVIEW',
  'SUPPORT_INTERNAL_NOTE',
  'NOTIFICATIONS_OPS',
  'REVIEW_MODERATE',
  'TRUST_SUSPEND_REINSTATE',
  'COMMERCIAL_PLAN_MANAGE',
  'AGREEMENT_ACTIVATE',
  'FINANCE_BILLING_RUN',
  'INVOICE_READ',
  'INVOICE_MANAGE',
  'INVOICE_ISSUE',
  'RECEIPT_RECONCILE',
  'ADJUSTMENT_APPROVE_POST',
  'FINANCE_REPORT_READ',
  'CRM_LEAD_CONVERT',
  'CONTENT_PUBLISH',
  'CONFIG_MANAGE',
  'PROVIDER_OFFBOARD',
  'AUDIT_READ',
  'ADMIN_OVERRIDE',
]);

const PLATFORM_ACTION_ROLES: Partial<Record<PermissionAction, PlatformRole[]>> = {
  PROVIDER_READ: [
    'SALES_ONBOARDING',
    'VERIFICATION_ADMIN',
    'SUPPORT_AGENT',
    'FINANCE_ADMIN',
    'SUPER_ADMIN',
  ],
  BRANCH_READ: [
    'SALES_ONBOARDING',
    'VERIFICATION_ADMIN',
    'SUPPORT_AGENT',
    'FINANCE_ADMIN',
    'SUPER_ADMIN',
  ],
  DOCUMENT_DOWNLOAD: ['VERIFICATION_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'],
  DOCUMENT_REVIEW: ['VERIFICATION_ADMIN', 'SUPER_ADMIN'],
  PUBLICATION_MANAGE: ['SUPER_ADMIN'],
  TICKET_REVIEW: ['SUPPORT_AGENT', 'VERIFICATION_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'],
  SUPPORT_INTERNAL_NOTE: ['SUPPORT_AGENT', 'VERIFICATION_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'],
  NOTIFICATIONS_OPS: ['SUPPORT_AGENT', 'SUPER_ADMIN'],
  REVIEW_MODERATE: ['VERIFICATION_ADMIN', 'SUPER_ADMIN'],
  TRUST_SUSPEND_REINSTATE: ['VERIFICATION_ADMIN', 'SUPER_ADMIN'],
  COMMERCIAL_PLAN_MANAGE: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  AGREEMENT_ACTIVATE: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  FINANCE_BILLING_RUN: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  INVOICE_READ: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  INVOICE_MANAGE: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  INVOICE_ISSUE: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  RECEIPT_RECONCILE: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  ADJUSTMENT_REQUEST: ['SUPPORT_AGENT', 'FINANCE_ADMIN', 'SUPER_ADMIN'],
  ADJUSTMENT_APPROVE_POST: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  FINANCE_REPORT_READ: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  CRM_LEAD_READ: ['SALES_ONBOARDING', 'SUPER_ADMIN'],
  CRM_LEAD_WRITE: ['SALES_ONBOARDING', 'SUPER_ADMIN'],
  CRM_LEAD_CONVERT: ['SALES_ONBOARDING', 'SUPER_ADMIN'],
  CONTENT_MANAGE: ['SUPPORT_AGENT', 'SALES_ONBOARDING', 'SUPER_ADMIN'],
  CONTENT_PUBLISH: ['SUPER_ADMIN'],
  CONFIG_MANAGE: ['SUPER_ADMIN'],
  PROVIDER_OFFBOARD: ['VERIFICATION_ADMIN', 'SUPER_ADMIN'],
  EXPORT_CREATE: [
    'SALES_ONBOARDING',
    'SUPPORT_AGENT',
    'FINANCE_ADMIN',
    'VERIFICATION_ADMIN',
    'SUPER_ADMIN',
  ],
  EXPORT_DOWNLOAD: [
    'SALES_ONBOARDING',
    'SUPPORT_AGENT',
    'FINANCE_ADMIN',
    'VERIFICATION_ADMIN',
    'SUPER_ADMIN',
  ],
  ANALYTICS_READ: [
    'SALES_ONBOARDING',
    'SUPPORT_AGENT',
    'FINANCE_ADMIN',
    'VERIFICATION_ADMIN',
    'SUPER_ADMIN',
  ],
  AUDIT_READ: ['VERIFICATION_ADMIN', 'SUPPORT_AGENT', 'FINANCE_ADMIN', 'SUPER_ADMIN'],
  ADMIN_OVERRIDE: ['SUPER_ADMIN'],
};

/**
 * Evaluates actor + action + resource + current tenant/branch scope.
 * Never grants permissions from client-supplied roles or missing branch scopes.
 */
export function evaluateAuthorization(
  principal: AuthenticatedPrincipal,
  action: PermissionAction,
  scope: AuthorizationScope = {},
): AuthorizationDecision {
  if (principal.accountStatus !== 'ACTIVE') {
    return { allowed: false, reason: 'ACCOUNT_INACTIVE' };
  }

  // Own profile & invitation acceptance are available to any active authenticated user
  if (action === 'PROFILE_READ_OWN' || action === 'PROFILE_UPDATE_OWN') {
    if (scope.targetUserId && scope.targetUserId !== principal.userId) {
      return { allowed: false, reason: 'FORBIDDEN' };
    }
    return { allowed: true, matchedRole: 'CUSTOMER' };
  }

  if (
    action === 'PROVIDER_DRAFT_CREATE' ||
    action === 'INVITATION_ACCEPT' ||
    action === 'TICKET_CREATE'
  ) {
    return { allowed: true, matchedRole: 'CUSTOMER' };
  }

  // Check platform roles
  const eligiblePlatformRoles = PLATFORM_ACTION_ROLES[action];
  if (eligiblePlatformRoles) {
    const matchedPlatformRole = principal.platformRoles.find((r) =>
      eligiblePlatformRoles.includes(r),
    );
    if (matchedPlatformRole) {
      if (PRIVILEGED_PLATFORM_ACTIONS.has(action) && principal.aal !== 'aal2') {
        return { allowed: false, reason: 'MFA_REQUIRED' };
      }
      return { allowed: true, matchedRole: matchedPlatformRole };
    }
  }

  // Provider / branch scoped actions require a providerId
  if (!scope.providerId) {
    return { allowed: false, reason: 'FORBIDDEN' };
  }

  const activeMemberships = principal.memberships.filter(
    (m) => m.status === 'ACTIVE' && m.providerId === scope.providerId,
  );

  for (const membership of activeMemberships) {
    if (membership.role === 'PROVIDER_OWNER') {
      // Provider owner can perform all provider-level and branch-level operations within own provider
      if (
        action === 'PROVIDER_READ' ||
        action === 'PROVIDER_UPDATE' ||
        action === 'BRANCH_CREATE' ||
        action === 'BRANCH_READ' ||
        action === 'BRANCH_UPDATE' ||
        action === 'MEMBERSHIP_LIST' ||
        action === 'MEMBERSHIP_REVOKE' ||
        action === 'INVITATION_CREATE' ||
        action === 'INVITATION_REVOKE' ||
        action === 'DOCUMENT_UPLOAD' ||
        action === 'DOCUMENT_DOWNLOAD' ||
        action === 'EXPORT_CREATE' ||
        action === 'EXPORT_DOWNLOAD' ||
        action === 'CATALOGUE_MANAGE' ||
        action === 'VERIFICATION_SUBMIT' ||
        action === 'PUBLICATION_MANAGE' ||
        action === 'BOOKING_READ' ||
        action === 'BOOKING_DECIDE' ||
        action === 'MANUAL_BLOCK_MANAGE' ||
        action === 'AGREEMENT_ACCEPT' ||
        action === 'INVOICE_READ' ||
        action === 'BILLING_DISPUTE_CREATE' ||
        action === 'FINANCE_REPORT_READ' ||
        action === 'AUDIT_READ'
      ) {
        return { allowed: true, matchedRole: 'PROVIDER_OWNER' };
      }
    }

    if (membership.role === 'BRANCH_MANAGER') {
      // Branch manager MUST match the explicit branchId; missing branchId never grants provider-wide access
      const matchesBranch = Boolean(scope.branchId && membership.branchId === scope.branchId);
      if (
        (action === 'PROVIDER_READ' && membership.branchId !== null) ||
        (matchesBranch &&
          (action === 'BRANCH_READ' ||
            action === 'BRANCH_UPDATE' ||
            action === 'EXPORT_CREATE' ||
            action === 'EXPORT_DOWNLOAD' ||
            action === 'CATALOGUE_MANAGE' ||
            action === 'BOOKING_READ' ||
            action === 'BOOKING_DECIDE' ||
            action === 'MANUAL_BLOCK_MANAGE' ||
            action === 'MEMBERSHIP_LIST'))
      ) {
        return { allowed: true, matchedRole: 'BRANCH_MANAGER' };
      }
    }

    if (membership.role === 'SERVICE_STAFF') {
      // Service staff receive minimal read access only for their assigned branch
      const matchesBranch = Boolean(scope.branchId && membership.branchId === scope.branchId);
      if (matchesBranch && action === 'BRANCH_READ') {
        return { allowed: true, matchedRole: 'SERVICE_STAFF' };
      }
    }
  }

  return { allowed: false, reason: 'FORBIDDEN' };
}
