'use client';

import { useState } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { SignOut } from '../SignOut';
import { AdminOverviewTab } from './AdminOverviewTab';
import { AdminCrmTab } from './AdminCrmTab';
import { AdminVerificationTab } from './AdminVerificationTab';
import { AdminProvidersTrustTab } from './AdminProvidersTrustTab';
import { AdminCategoriesCitiesTab } from './AdminCategoriesCitiesTab';
import { AdminBookingsTab } from './AdminBookingsTab';
import { AdminSupportTab } from './AdminSupportTab';
import { AdminFinanceTab } from './AdminFinanceTab';
import { AdminAuditContentTab } from './AdminAuditContentTab';

type AdminTabId =
  | 'overview'
  | 'crm'
  | 'verification'
  | 'trust'
  | 'config'
  | 'bookings'
  | 'support'
  | 'finance'
  | 'audit';

const TABS: Array<{ id: AdminTabId; label: string; short: string }> = [
  { id: 'overview', label: 'Overview', short: 'OV' },
  { id: 'crm', label: 'CRM & Onboarding', short: 'CR' },
  { id: 'verification', label: 'Verification Desk', short: 'VR' },
  { id: 'trust', label: 'Providers & Trust', short: 'TR' },
  { id: 'config', label: 'Categories & Cities', short: 'CC' },
  { id: 'bookings', label: 'Booking Oversight', short: 'BK' },
  { id: 'support', label: 'Support & Disputes', short: 'SP' },
  { id: 'finance', label: 'Finance & Billing', short: 'FN' },
  { id: 'audit', label: 'Audit Logs & Content', short: 'AU' },
];

export function AdminConsoleShell({
  platformRoles,
  aal,
}: {
  platformRoles: string[];
  aal: string;
}) {
  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className={`bk-admin-shell${collapsed ? ' is-collapsed' : ''}`}>
      <aside className={`bk-admin-sidebar${collapsed ? ' is-collapsed' : ''}`} aria-label="Admin sections">
        <button
          type="button"
          className="bk-btn bk-btn--secondary"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          style={{ marginBottom: '0.5rem' }}
        >
          {collapsed ? 'Expand' : 'Collapse sidebar'}
        </button>

        {TABS.map((tab) => (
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
            <h1 style={{ margin: 0, fontSize: '1.25rem' }}>BOOKKARO Admin Console</h1>
            <StatusBadge
              tone={aal === 'aal2' ? 'confirmed' : 'error'}
              label={`MFA: ${aal.toUpperCase()}`}
            />
            <span className="bk-muted">{platformRoles.join(' · ')}</span>
          </div>
          <div className="bk-admin-row-actions">
            <SignOut />
          </div>
        </header>

        <div className="bk-admin-content">
          {activeTab === 'overview' && <AdminOverviewTab platformRoles={platformRoles} />}
          {activeTab === 'crm' && <AdminCrmTab />}
          {activeTab === 'verification' && <AdminVerificationTab />}
          {activeTab === 'trust' && <AdminProvidersTrustTab />}
          {activeTab === 'config' && <AdminCategoriesCitiesTab />}
          {activeTab === 'bookings' && <AdminBookingsTab />}
          {activeTab === 'support' && <AdminSupportTab />}
          {activeTab === 'finance' && <AdminFinanceTab />}
          {activeTab === 'audit' && <AdminAuditContentTab />}
        </div>
      </div>
    </div>
  );
}
