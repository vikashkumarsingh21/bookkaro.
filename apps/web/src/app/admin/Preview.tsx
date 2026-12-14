'use client';

import { useState } from 'react';
import { Button, CardSkeleton, EmptyState, StatusBadge } from '@bookkaro/ui';
import { DEMO_ADMIN_ONBOARDING_QUEUE } from '../../data/demo-businesses';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

export default function AdminPreviewPage() {
  const [viewMode, setViewMode] = useState<
    'QUEUE' | 'CRM' | 'CONFIG' | 'OFFBOARDING' | 'FINANCE' | 'ANALYTICS' | 'LOADING' | 'EMPTY'
  >('QUEUE');

  return (
    <div>
      <SiteHeader activePath="/admin" />

      <main id="main-content" style={{ maxWidth: '1160px', margin: '0 auto', padding: '28px 16px' }}>
        <div
          style={{
            backgroundColor: 'var(--bk-status-requested-bg)',
            border: '1px solid var(--bk-status-requested-border)',
            borderRadius: 'var(--bk-radius-md)',
            padding: '14px 16px',
            marginBottom: '20px',
            color: 'var(--bk-status-requested-fg)',
            fontSize: '0.9375rem',
          }}
        >
          <strong>Development-only admin preview:</strong> Production admin routes require MFA and
          server-side verification in Milestone 2. Uploading a document does not verify or publish a
          provider.
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
            marginBottom: '20px',
          }}
        >
          <div>
            <StatusBadge tone="demo" label="Operations & Onboarding Queue (Demo)" />
            <h1 style={{ margin: '8px 0 4px', fontSize: '1.75rem', fontWeight: 800 }}>
              Platform administration preview
            </h1>
            <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
              Launch categories: HOTEL_STAY · RESTAURANT_TABLE · SALON_APPOINTMENT
            </p>
          </div>

          <div role="group" aria-label="Preview admin states" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button
              variant={viewMode === 'QUEUE' ? 'primary' : 'secondary'}
              onClick={() => setViewMode('QUEUE')}
            >
              Verification queue
            </Button>
            <Button
              variant={viewMode === 'CRM' ? 'primary' : 'secondary'}
              onClick={() => setViewMode('CRM')}
            >
              Onboarding &amp; CRM
            </Button>
            <Button
              variant={viewMode === 'CONFIG' ? 'primary' : 'secondary'}
              onClick={() => setViewMode('CONFIG')}
            >
              Config &amp; content
            </Button>
            <Button
              variant={viewMode === 'OFFBOARDING' ? 'primary' : 'secondary'}
              onClick={() => setViewMode('OFFBOARDING')}
            >
              Offboarding
            </Button>
            <Button
              variant={viewMode === 'FINANCE' ? 'primary' : 'secondary'}
              onClick={() => setViewMode('FINANCE')}
            >
              Finance &amp; billing
            </Button>
            <Button
              variant={viewMode === 'ANALYTICS' ? 'primary' : 'secondary'}
              onClick={() => setViewMode('ANALYTICS')}
            >
              Analytics &amp; exports
            </Button>
            <Button
              variant={viewMode === 'LOADING' ? 'primary' : 'secondary'}
              onClick={() => setViewMode('LOADING')}
            >
              Loading state
            </Button>
            <Button
              variant={viewMode === 'EMPTY' ? 'primary' : 'secondary'}
              onClick={() => setViewMode('EMPTY')}
            >
              Empty state
            </Button>
          </div>
        </div>

        {viewMode === 'LOADING' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : viewMode === 'CRM' ? (
          <section
            aria-labelledby="adm-crm-heading"
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <StatusBadge tone="demo" label="Sales & Onboarding · CRM_LEAD_*" />
            <h2 id="adm-crm-heading" style={{ margin: 0, fontSize: '1.25rem' }}>
              Unified Onboarding &amp; CRM Pipeline
            </h2>
            <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
              Stage progression: Captured → Contacted → Demo → Proposal → Verification →
              Configuration → Live (published only). Sales conversion is idempotent on{' '}
              <code>canonicalIntakeKey</code> and never grants verification or auto-merges tenants.
            </p>
          </section>
        ) : viewMode === 'CONFIG' ? (
          <section
            aria-labelledby="adm-config-heading"
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <StatusBadge tone="requested" label="Super Admin · CONFIG_MANAGE / CONTENT_PUBLISH (aal2)" />
            <h2 id="adm-config-heading" style={{ margin: 0, fontSize: '1.25rem' }}>
              Category, Location &amp; Editorial Content Controls
            </h2>
            <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
              Only launch strategies (<code>HOTEL_STAY</code>, <code>RESTAURANT_TABLE</code>,{' '}
              <code>SALON_APPOINTMENT</code>) are enabled. Editorial content follows Draft → Review
              → Published with sanitized HTML and explicit promotional disclosures.
            </p>
          </section>
        ) : viewMode === 'OFFBOARDING' ? (
          <section
            aria-labelledby="adm-offboarding-heading"
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <StatusBadge tone="requested" label="Provider Closure · PROVIDER_OFFBOARD (aal2)" />
            <h2 id="adm-offboarding-heading" style={{ margin: 0, fontSize: '1.25rem' }}>
              Controlled Provider Deactivation &amp; Closure
            </h2>
            <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
              Offboarding blocks new requests first, enumerates active bookings, open tickets,
              billing exceptions, and disputes, and rechecks obligations under lock before
              finalization without cascade-deleting shared user accounts.
            </p>
          </section>
        ) : viewMode === 'ANALYTICS' ? (
          <section
            aria-labelledby="adm-analytics-heading"
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <StatusBadge tone="demo" label="Read Models · ANALYTICS_READ / EXPORT_*" />
            <h2 id="adm-analytics-heading" style={{ margin: 0, fontSize: '1.25rem' }}>
              Operational Metrics &amp; Scoped CSV Exports
            </h2>
            <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
              Search-to-request conversion: <strong>Not available</strong> (requires live{' '}
              <code>search_session_telemetry</code>). Exports reauthorize on download and neutralize
              formula-like text cells.
            </p>
          </section>
        ) : viewMode === 'FINANCE' ? (
          <section
            aria-labelledby="adm-finance-heading"
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
              display: 'grid',
              gap: '16px',
            }}
          >
            <div>
              <StatusBadge tone="requested" label="Finance Admin · Requires aal2 MFA" />
              <h2 id="adm-finance-heading" style={{ margin: '8px 0 6px', fontSize: '1.25rem' }}>
                Commercial Plans, Billing Runs &amp; Reconciliation
              </h2>
              <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
                Accrued fees, issued invoices, and verified collections are distinct reconciliation
                stages and are never summed together.
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '12px',
              }}
            >
              <div style={{ padding: '14px', border: '1px solid var(--bk-divider)', borderRadius: 'var(--bk-radius-sm)' }}>
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                  Issuer &amp; Tax Readiness
                </div>
                <strong>Blocked until configured</strong>
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)', marginTop: '4px' }}>
                  Requires active billing_issuer_configs (non-UNCONFIGURED tax)
                </div>
              </div>
              <div style={{ padding: '14px', border: '1px solid var(--bk-divider)', borderRadius: 'var(--bk-radius-sm)' }}>
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                  Billing Consumer Checkpoint
                </div>
                <strong>BILLING_LEDGER_CONSUMER</strong>
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)', marginTop: '4px' }}>
                  Independent from notification outbox progress
                </div>
              </div>
              <div style={{ padding: '14px', border: '1px solid var(--bk-divider)', borderRadius: 'var(--bk-radius-sm)' }}>
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                  Receipt Reconciliation &amp; Adjustments
                </div>
                <strong>FINANCE_ADMIN + aal2</strong>
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)', marginTop: '4px' }}>
                  Linked debit/credit/reversal entries only; no direct ledger edit
                </div>
              </div>
            </div>
          </section>
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="No providers pending verification"
            description="All onboarding applications for Patna, Bihar have been reviewed."
            actionLabel="Restore demo queue"
            onAction={() => setViewMode('QUEUE')}
          />
        ) : (
          <section
            aria-labelledby="adm-queue-heading"
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
            }}
          >
            <h2 id="adm-queue-heading" style={{ margin: '0 0 12px', fontSize: '1.25rem' }}>
              Provider onboarding &amp; verification queue (Demo)
            </h2>

            <div className="bk-table-wrap">
              <table className="bk-table">
                <thead>
                  <tr>
                    <th>Business</th>
                    <th>Category</th>
                    <th>Stage &amp; readiness</th>
                    <th>Publication</th>
                  </tr>
                </thead>
                <tbody>
                  {DEMO_ADMIN_ONBOARDING_QUEUE.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Business">
                        <strong>{row.businessName}</strong>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                          {row.city}
                        </div>
                      </td>
                      <td data-label="Category">{row.category}</td>
                      <td data-label="Readiness">
                        <div>{row.readinessLabel}</div>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                          {row.documentStatus}
                        </div>
                      </td>
                      <td data-label="Publication">
                        <StatusBadge tone="requested" label="Unpublished (Review pending)" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
