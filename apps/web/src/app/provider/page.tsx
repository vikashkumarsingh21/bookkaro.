'use client';

import { useState } from 'react';
import type { LaunchCategory } from '@bookkaro/contracts';
import { formatInrFromPaise } from '@bookkaro/contracts';
import { Button, InputField, StatusBadge } from '@bookkaro/ui';
import { DEMO_PROVIDER_SCOPES } from '../../data/demo-businesses';
import { SiteHeader } from '../../components/SiteHeader';
import { SiteFooter } from '../../components/SiteFooter';

type WorkspaceTab = 'QUEUE' | 'OFFERINGS' | 'INVENTORY' | 'POLICIES' | 'READINESS' | 'BILLING';

export default function ProviderPreviewPage() {
  const [selectedScope, setSelectedScope] = useState<LaunchCategory>('HOTEL_STAY');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('QUEUE');

  // Local interactive configuration state (reflects Milestone 3 forms; persisted via /v1 API when authenticated)
  const [hotelStockDate, setHotelStockDate] = useState('2026-12-18');
  const [hotelTotalUnits, setHotelTotalUnits] = useState('6');
  const [restTableCode, setRestTableCode] = useState('T-05');
  const [restTableSeats, setRestTableSeats] = useState('4');
  const [salonServiceName, setSalonServiceName] = useState('Haircut & styling');
  const [salonDuration, setSalonDuration] = useState('45');
  const [salonBufferAfter, setSalonBufferAfter] = useState('15');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const scope = DEMO_PROVIDER_SCOPES[selectedScope];
  if (!scope) return null;

  function handlePreviewSave(event: React.FormEvent<HTMLFormElement>, label: string) {
    event.preventDefault();
    setSaveNotice(
      `${label} validated locally. Connect an authenticated Supabase session + PostgreSQL /v1 API to persist to the database.`,
    );
  }

  return (
    <div>
      <SiteHeader activePath="/provider" />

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
          <strong>Provider Catalogue &amp; Readiness Workspace (Milestone 3):</strong> Scoped to{' '}
          <code>{scope.providerId}</code>. Switching accounts here previews separate category
          configurations; real saves require an authenticated <code>PROVIDER_OWNER</code> or{' '}
          <code>BRANCH_MANAGER</code> session against <code>/v1</code>.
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
            <StatusBadge tone="demo" label={`Scoped preview · ${scope.providerId}`} />
            <h1 style={{ margin: '8px 0 4px', fontSize: '1.75rem', fontWeight: 800 }}>
              {scope.businessName}
            </h1>
            <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
              {scope.branchName} · Category: {scope.category}
            </p>
          </div>

          <div
            role="group"
            aria-label="Switch scoped demo provider"
            style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
          >
            <Button
              variant={selectedScope === 'HOTEL_STAY' ? 'primary' : 'secondary'}
              onClick={() => {
                setSelectedScope('HOTEL_STAY');
                setSaveNotice(null);
              }}
            >
              Hotel account
            </Button>
            <Button
              variant={selectedScope === 'RESTAURANT_TABLE' ? 'primary' : 'secondary'}
              onClick={() => {
                setSelectedScope('RESTAURANT_TABLE');
                setSaveNotice(null);
              }}
            >
              Restaurant account
            </Button>
            <Button
              variant={selectedScope === 'SALON_APPOINTMENT' ? 'primary' : 'secondary'}
              onClick={() => {
                setSelectedScope('SALON_APPOINTMENT');
                setSaveNotice(null);
              }}
            >
              Salon account
            </Button>
          </div>
        </div>

        {/* Workspace Section Tabs */}
        <div
          role="tablist"
          aria-label="Provider catalogue sections"
          style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px' }}
        >
          {(
            [
              ['QUEUE', 'Booking queue & blocks'],
              ['OFFERINGS', 'Offerings & pricing'],
              ['INVENTORY', 'Inventory & calendars'],
              ['POLICIES', 'Policies & media'],
              ['READINESS', 'Verification & readiness'],
              ['BILLING', 'Agreements & billing'],
            ] as const
          ).map(([tabId, label]) => (
            <Button
              key={tabId}
              role="tab"
              aria-selected={activeTab === tabId}
              variant={activeTab === tabId ? 'primary' : 'secondary'}
              onClick={() => setActiveTab(tabId)}
            >
              {label}
            </Button>
          ))}
        </div>

        {saveNotice ? (
          <p
            role="status"
            style={{
              margin: '0 0 16px',
              padding: '12px 14px',
              backgroundColor: 'var(--bk-surface-muted)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-sm)',
              fontSize: '0.875rem',
            }}
          >
            {saveNotice}
          </p>
        ) : null}

        {activeTab === 'QUEUE' ? (
          <section
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '1.25rem' }}>
              Booking Request Queue &amp; Manual Blocks
            </h2>
            <p style={{ margin: '0 0 14px', color: 'var(--bk-text-secondary)', fontSize: '0.875rem' }}>
              Accepting a <code>REQUESTED</code> booking allocates category inventory atomically
              and transitions directly to <code>CONFIRMED</code>. Confirmed bookings support
              cancellation, amendment proposals/rescheduling, category fulfilment evidence, final
              bills, completion, no-show, and linked challenge cases via <code>/v1/bookings</code>.
            </p>
            <div className="bk-table-wrap">
              <table className="bk-table">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Customer</th>
                    <th>Selection &amp; deadline</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {scope.pendingRequests.map((req) => (
                    <tr key={req.demoReference}>
                      <td data-label="Reference">
                        <strong>{req.demoReference}</strong>
                      </td>
                      <td data-label="Customer">{req.customerLabel}</td>
                      <td data-label="Selection">
                        <div>{req.summary}</div>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                          {req.deadlineLabel}
                        </div>
                      </td>
                      <td data-label="Status">
                        <StatusBadge
                          tone={req.status === 'REQUESTED' ? 'requested' : 'confirmed'}
                          label={
                            req.status === 'REQUESTED'
                              ? 'Requested — awaiting provider decision'
                              : 'Confirmed — capacity secured'
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {activeTab === 'OFFERINGS' ? (
          <section
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
            }}
          >
            <h2 style={{ margin: '0 0 12px', fontSize: '1.25rem' }}>
              {selectedScope === 'HOTEL_STAY'
                ? 'Hotel Room Types & Rate Plans'
                : selectedScope === 'RESTAURANT_TABLE'
                  ? 'Restaurant Tables & Session Rules'
                  : 'Salon Services & Staff Eligibility'}
            </h2>

            {selectedScope === 'HOTEL_STAY' ? (
              <form
                onSubmit={(e) => handlePreviewSave(e, 'Hotel stock configuration')}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                  gap: '12px',
                  alignItems: 'end',
                }}
              >
                <InputField
                  id="prov-hotel-date"
                  label="Stay date (local YYYY-MM-DD)"
                  type="date"
                  value={hotelStockDate}
                  onChange={(e) => setHotelStockDate(e.target.value)}
                />
                <InputField
                  id="prov-hotel-units"
                  label="Total saleable rooms"
                  type="number"
                  min={0}
                  value={hotelTotalUnits}
                  onChange={(e) => setHotelTotalUnits(e.target.value)}
                  hint="Never below committed allocated_units."
                />
                <Button type="submit" variant="primary">
                  Save nightly stock
                </Button>
              </form>
            ) : selectedScope === 'RESTAURANT_TABLE' ? (
              <form
                onSubmit={(e) => handlePreviewSave(e, 'Restaurant table')}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                  gap: '12px',
                  alignItems: 'end',
                }}
              >
                <InputField
                  id="prov-table-code"
                  label="Table code"
                  value={restTableCode}
                  onChange={(e) => setRestTableCode(e.target.value)}
                />
                <InputField
                  id="prov-table-seats"
                  label="Seating capacity"
                  type="number"
                  min={1}
                  value={restTableSeats}
                  onChange={(e) => setRestTableSeats(e.target.value)}
                  hint="One party fits one physical table."
                />
                <Button type="submit" variant="primary">
                  Add physical table
                </Button>
              </form>
            ) : (
              <form
                onSubmit={(e) => handlePreviewSave(e, 'Salon service')}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
                  gap: '12px',
                  alignItems: 'end',
                }}
              >
                <InputField
                  id="prov-salon-service"
                  label="Service name"
                  value={salonServiceName}
                  onChange={(e) => setSalonServiceName(e.target.value)}
                />
                <InputField
                  id="prov-salon-dur"
                  label="Duration (minutes)"
                  type="number"
                  min={5}
                  value={salonDuration}
                  onChange={(e) => setSalonDuration(e.target.value)}
                />
                <InputField
                  id="prov-salon-buf"
                  label="Cleanup buffer (minutes)"
                  type="number"
                  min={0}
                  value={salonBufferAfter}
                  onChange={(e) => setSalonBufferAfter(e.target.value)}
                />
                <Button type="submit" variant="primary">
                  Save service
                </Button>
              </form>
            )}
          </section>
        ) : null}

        {activeTab === 'INVENTORY' ? (
          <section
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
            }}
          >
            <h2 style={{ margin: '0 0 12px', fontSize: '1.25rem' }}>{scope.inventorySummaryTitle}</h2>
            <div className="bk-table-wrap">
              <table className="bk-table">
                <thead>
                  <tr>
                    <th>Resource / Offering</th>
                    <th>Configuration summary</th>
                    <th>State</th>
                  </tr>
                </thead>
                <tbody>
                  {scope.inventoryRows.map((row) => (
                    <tr key={row.label}>
                      <td data-label="Resource">
                        <strong>{row.label}</strong>
                      </td>
                      <td data-label="Summary">{row.detail}</td>
                      <td data-label="State">
                        <StatusBadge tone="demo" label={row.statusLabel} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {activeTab === 'POLICIES' ? (
          <section
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '1.25rem' }}>
              Customer Policies &amp; Public Media
            </h2>
            <p style={{ margin: '0 0 12px', color: 'var(--bk-text-secondary)' }}>
              Published policy versions are immutable (`trg_immutable_published_policy`). Editing
              published terms creates a new version so historical bookings keep their snapshotted
              terms. Public listing photos are stored separately from private verification
              documents.
            </p>
            <div style={{ fontSize: '0.875rem', color: 'var(--bk-text)' }}>
              Illustrative currency unit check: {formatInrFromPaise(240000)} (stored as integer
              paise <code>240000</code>).
            </div>
          </section>
        ) : null}

        {activeTab === 'READINESS' ? (
          <section
            style={{
              backgroundColor: 'var(--bk-surface)',
              border: '1px solid var(--bk-divider)',
              borderRadius: 'var(--bk-radius-md)',
              padding: '20px',
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '1.25rem' }}>
              Publication Readiness &amp; Verification Gates
            </h2>
            <p style={{ margin: '0 0 16px', color: 'var(--bk-text-secondary)' }}>
              Publication is blocked server-side until all 9 readiness checks pass. Uploading a
              document alone does not verify or publish a business.
            </p>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '8px' }}>
              <li>Supported launch category ({selectedScope}): Ready</li>
              <li>Approved verification case: Pending reviewer decision</li>
              <li>Branch address &amp; PostGIS coordinates: Required before publish</li>
              <li>Published customer policy version: Required before publish</li>
              <li>Active signed commercial agreement: Required before publish</li>
              <li>Platform booking engine (Milestone 4): Not yet enabled</li>
            </ul>
          </section>
        ) : null}

        {activeTab === 'BILLING' ? (
          <section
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
              <StatusBadge tone="demo" label="Illustrative billing preview · No live invoices" />
              <h2 style={{ margin: '8px 0 6px', fontSize: '1.25rem' }}>
                Commercial Agreement, Statements &amp; Receipts
              </h2>
              <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
                Customer service charges are paid directly to your business. BOOKKARO invoices cover
                your accepted subscription or completed-booking commission agreement only.
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '12px',
              }}
            >
              <div
                style={{
                  padding: '14px',
                  border: '1px solid var(--bk-divider)',
                  borderRadius: 'var(--bk-radius-sm)',
                }}
              >
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                  Active Agreement Mode
                </div>
                <strong style={{ fontSize: '1.0625rem' }}>
                  {selectedScope === 'HOTEL_STAY' ? 'COMMISSION (Test fixture)' : 'SUBSCRIPTION (Test fixture)'}
                </strong>
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)', marginTop: '4px' }}>
                  Timezone: Asia/Kolkata · Currency: INR
                </div>
              </div>
              <div
                style={{
                  padding: '14px',
                  border: '1px solid var(--bk-divider)',
                  borderRadius: 'var(--bk-radius-sm)',
                }}
              >
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                  Example Commission Calculation
                </div>
                <strong style={{ fontSize: '1.0625rem' }}>
                  {formatInrFromPaise(12000)} (on {formatInrFromPaise(150000)} × 0.08)
                </strong>
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)', marginTop: '4px' }}>
                  Tax disclosed separately per active issuer config
                </div>
              </div>
              <div
                style={{
                  padding: '14px',
                  border: '1px solid var(--bk-divider)',
                  borderRadius: 'var(--bk-radius-sm)',
                }}
              >
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)' }}>
                  Unapplied Receipt Credits
                </div>
                <strong style={{ fontSize: '1.0625rem' }}>{formatInrFromPaise(0)}</strong>
                <div style={{ fontSize: '0.8125rem', color: 'var(--bk-text-secondary)', marginTop: '4px' }}>
                  Verified via /v1/finance/receipts
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <Button
                variant="secondary"
                onClick={() =>
                  setSaveNotice(
                    'Statement PDF/document download requires an authenticated session against GET /v1/finance/invoices/:id/document.',
                  )
                }
              >
                Preview statement download
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  setSaveNotice(
                    'Billing disputes are submitted via POST /v1/providers/:providerId/billing-disputes and preserve original invoice snapshots.',
                  )
                }
              >
                Open billing dispute
              </Button>
            </div>
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
