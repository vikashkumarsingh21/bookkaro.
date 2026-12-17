'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { ScopedMembership } from '@bookkaro/contracts';
import { StatusBadge } from '@bookkaro/ui';
import { callDomainApi } from '../../lib/api-client';
import { SignOut } from '../SignOut';
import { ProviderOverviewTab } from './ProviderOverviewTab';
import { ProviderQueueTab } from './ProviderQueueTab';
import { ProviderInventoryTab } from './ProviderInventoryTab';
import { ProviderBlocksTab } from './ProviderBlocksTab';
import { ProviderTeamBranchesTab } from './ProviderTeamBranchesTab';
import { ProviderVerificationTab } from './ProviderVerificationTab';
import { ProviderStatementsSupportTab } from './ProviderStatementsSupportTab';

type ProviderTabId =
  | 'overview'
  | 'queue'
  | 'inventory'
  | 'blocks'
  | 'team'
  | 'verification'
  | 'statements';

export function ProviderConsoleShell({
  memberships,
  current,
  primaryCategory,
  providerStatus = 'DRAFT',
  verificationStatus = 'NOT_SUBMITTED',
  rejectionReason = null,
}: {
  memberships: ScopedMembership[];
  current: ScopedMembership;
  primaryCategory: 'HOTEL_STAY' | 'RESTAURANT_TABLE' | 'SALON_APPOINTMENT';
  providerStatus?: string;
  verificationStatus?: string;
  rejectionReason?: string | null;
}) {
  const isVerified =
    providerStatus === 'ACTIVE' ||
    providerStatus === 'APPROVED' ||
    providerStatus === 'PUBLISHED';
  const isSuspended = providerStatus === 'SUSPENDED';
  const isOnboardingLocked = !isVerified && !isSuspended;

  const [activeTab, setActiveTab] = useState<ProviderTabId>(
    isOnboardingLocked ? 'verification' : 'overview',
  );
  const [collapsed, setCollapsed] = useState(false);
  const [billingStatus, setBillingStatus] = useState<'ACTIVE' | 'GRACE_PERIOD' | 'PAUSED_OVERDUE'>('ACTIVE');

  const isOwner = current.role === 'PROVIDER_OWNER';
  const isManagerOrOwner = current.role === 'PROVIDER_OWNER' || current.role === 'BRANCH_MANAGER';
  const canDecide = isVerified && isManagerOrOwner;
  const activeBranchId = current.branchId ?? null;

  useEffect(() => {
    if (!isOwner || isOnboardingLocked) return;
    let active = true;
    void callDomainApi<{ agreements?: Array<{ billing_status?: string; status?: string }> }>(
      `/providers/${current.providerId}/invoices`,
    ).then((res) => {
      if (!active || !res.ok) return;
      const ag = (res.data.agreements ?? []).find((a) => a.status === 'ACTIVE') ?? res.data.agreements?.[0];
      if (ag?.billing_status === 'GRACE_PERIOD' || ag?.billing_status === 'PAUSED_OVERDUE') {
        setBillingStatus(ag.billing_status);
      } else {
        setBillingStatus('ACTIVE');
      }
    });
    return () => {
      active = false;
    };
  }, [current.providerId, isOnboardingLocked, isOwner]);

  const tabs: Array<{ id: ProviderTabId; label: string; short: string; visible: boolean }> = [
    { id: 'overview', label: 'Overview', short: 'OV', visible: !isOnboardingLocked },
    { id: 'queue', label: 'Bookings Queue', short: 'BQ', visible: !isOnboardingLocked },
    {
      id: 'inventory',
      label: 'Inventory & Offerings',
      short: 'IN',
      visible: isVerified && isManagerOrOwner && Boolean(activeBranchId),
    },
    {
      id: 'blocks',
      label: 'Manual Blocks',
      short: 'MB',
      visible: isVerified && isManagerOrOwner && Boolean(activeBranchId),
    },
    { id: 'team', label: 'Team & Branches', short: 'TM', visible: isVerified && isOwner },
    {
      id: 'verification',
      label: 'Onboarding & KYC',
      short: 'VR',
      visible: isOwner || isOnboardingLocked,
    },
    {
      id: 'statements',
      label: isOwner ? 'Billing & Plan' : 'Support',
      short: 'BP',
      visible: !isOnboardingLocked && isManagerOrOwner,
    },
  ];

  const visibleTabs = tabs.filter((t) => t.visible);

  return (
    <div className={`bk-admin-shell${collapsed ? ' is-collapsed' : ''}`}>
      <aside className={`bk-admin-sidebar${collapsed ? ' is-collapsed' : ''}`} aria-label="Provider sections">
        <button
          type="button"
          className="bk-btn bk-btn--secondary"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          style={{ marginBottom: '0.5rem' }}
        >
          {collapsed ? 'Expand' : 'Collapse sidebar'}
        </button>

        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className="bk-admin-nav-btn"
            aria-current={activeTab === tab.id ? 'page' : undefined}
            onClick={() => setActiveTab(tab.id)}
            title={tab.label}
          >
            <span>{collapsed ? tab.short : tab.label}</span>
          </button>
        ))}
      </aside>

      <div className="bk-admin-workspace">
        <header className="bk-admin-topbar">
          <div className="bk-admin-row-actions">
            <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Provider Portal</h1>
            <StatusBadge tone="confirmed" label={current.role.replaceAll('_', ' ')} />
            <StatusBadge
              tone={isVerified ? 'confirmed' : isSuspended ? 'error' : 'requested'}
              label={`Status: ${providerStatus}`}
            />
            {memberships.length > 1 && (
              <nav aria-label="Branch and provider switcher" className="bk-admin-row-actions">
                {memberships.map((m) => (
                  <Link
                    key={m.id}
                    href={`/provider?scope=${m.id}`}
                    className="bk-btn bk-btn--secondary"
                    style={{ textDecoration: 'none' }}
                  >
                    {m.role.replaceAll('_', ' ')} · {(m.branchId ?? m.providerId).slice(0, 8)}
                  </Link>
                ))}
              </nav>
            )}
          </div>
          <div className="bk-admin-row-actions">
            <SignOut />
          </div>
        </header>

        <div className="bk-admin-content">
          {billingStatus === 'PAUSED_OVERDUE' && (
            <div
              role="alert"
              className="bk-admin-card"
              style={{
                borderColor: 'var(--bk-status-error-border)',
                background: 'var(--bk-status-error-bg)',
                color: 'var(--bk-status-error-fg)',
              }}
            >
              <strong>New Bookings Paused (Overdue Invoice):</strong> Your invoice is overdue past
              the 7-day grace period. New incoming customer booking requests are paused until the
              overdue invoice is settled. Existing confirmed bookings and billing statements remain
              accessible.
            </div>
          )}

          {billingStatus === 'GRACE_PERIOD' && (
            <div
              role="status"
              className="bk-admin-card"
              style={{
                borderColor: 'var(--bk-status-requested-border)',
                background: 'var(--bk-status-requested-bg)',
                color: 'var(--bk-status-requested-fg)',
              }}
            >
              <strong>Payment Grace Period (7 Days):</strong> An issued invoice is past its due
              date. New incoming bookings will pause automatically after 7 days unless the invoice
              is settled.
            </div>
          )}

          {isSuspended && (
            <div
              role="alert"
              className="bk-admin-card"
              style={{
                borderColor: 'var(--bk-status-error-border)',
                background: 'var(--bk-status-error-bg)',
                color: 'var(--bk-status-error-fg)',
              }}
            >
              <strong>Account Suspended:</strong> New booking decisions and inventory edits are
              blocked. You retain read-only access to existing bookings, statements, and Support.
            </div>
          )}

          {isOnboardingLocked && (
            <div
              role="status"
              className="bk-admin-card"
              style={{
                borderColor: 'var(--bk-status-requested-border)',
                background: 'var(--bk-status-requested-bg)',
                color: 'var(--bk-status-requested-fg)',
              }}
            >
              <strong>Verification Required ({providerStatus}):</strong> Operational tabs remain
              locked until Trust verification approves this provider.
            </div>
          )}

          {activeTab === 'overview' && !isOnboardingLocked && (
            <ProviderOverviewTab
              providerId={current.providerId}
              branchId={activeBranchId}
              isProviderOwner={isOwner}
            />
          )}
          {activeTab === 'queue' && !isOnboardingLocked && (
            <ProviderQueueTab
              providerId={current.providerId}
              branchId={activeBranchId}
              canDecide={canDecide}
            />
          )}
          {activeTab === 'inventory' && isVerified && activeBranchId && (
            <ProviderInventoryTab
              providerId={current.providerId}
              branchId={activeBranchId}
              primaryCategory={primaryCategory}
            />
          )}
          {activeTab === 'blocks' && isVerified && activeBranchId && (
            <ProviderBlocksTab
              providerId={current.providerId}
              branchId={activeBranchId}
              primaryCategory={primaryCategory}
            />
          )}
          {activeTab === 'team' && isVerified && isOwner && (
            <ProviderTeamBranchesTab providerId={current.providerId} />
          )}
          {activeTab === 'verification' && (isOwner || isOnboardingLocked) && (
            <ProviderVerificationTab
              providerId={current.providerId}
              providerStatus={providerStatus}
              verificationStatus={verificationStatus}
              rejectionReason={rejectionReason}
            />
          )}
          {activeTab === 'statements' && !isOnboardingLocked && isManagerOrOwner && (
            <ProviderStatementsSupportTab
              providerId={current.providerId}
              canViewStatements={isOwner}
            />
          )}
        </div>
      </div>
    </div>
  );
}
