'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from './useAdminApi';

interface CrmLeadRow {
  id: string;
  lead_ref: string;
  business_name: string;
  category_code: string;
  contact_name: string;
  contact_phone: string;
  city: string;
  stage: string;
  converted_provider_id: string | null;
  version: number;
}

const LEAD_STAGES = [
  'CAPTURED',
  'CONTACTED',
  'DEMO',
  'PROPOSAL',
  'VERIFICATION',
  'CONFIGURATION',
  'LIVE',
] as const;

export function AdminCrmTab() {
  const { request } = useAdminApi();
  const [leads, setLeads] = useState<CrmLeadRow[]>([]);
  const [stageFilter, setStageFilter] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const query = stageFilter ? `?stage=${encodeURIComponent(stageFilter)}` : '';
    const res = await request<{ leads: CrmLeadRow[] }>(`/ops/crm/leads${query}`);
    if (res.ok) setLeads(res.data.leads);
    else setNotice(res.error.message);
  }, [request, stageFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setNotice('');
    const res = await request('/ops/crm/leads', {
      method: 'POST',
      body: {
        businessName: String(form.get('businessName') ?? ''),
        categoryCode: String(form.get('categoryCode') ?? 'HOTEL_STAY'),
        contactName: String(form.get('contactName') ?? ''),
        contactPhone: String(form.get('contactPhone') ?? ''),
        city: String(form.get('city') ?? 'Patna, Bihar'),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    event.currentTarget.reset();
    setNotice('Lead created.');
    await load();
  }

  async function advanceStage(lead: CrmLeadRow, nextStage: string) {
    setNotice('');
    const res = await request(`/ops/crm/leads/${lead.id}/stage`, {
      method: 'PATCH',
      body: { stage: nextStage, expectedVersion: lead.version, note: 'Updated via Admin CRM' },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice(`Lead ${lead.lead_ref} moved to ${nextStage}.`);
    await load();
  }

  async function convertLead(lead: CrmLeadRow) {
    setNotice('');
    const res = await request(`/ops/crm/leads/${lead.id}/convert`, {
      method: 'POST',
      body: { expectedVersion: lead.version },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice(`Lead ${lead.lead_ref} converted to provider.`);
    await load();
  }

  return (
    <section aria-labelledby="admin-crm-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="admin-crm-heading" style={{ margin: 0 }}>
        CRM &amp; Partner Onboarding
      </h2>

      <form className="bk-live-form" onSubmit={(e) => void createLead(e)}>
        <h3 style={{ margin: 0 }}>New Partner Lead</h3>
        <label>
          Business Name
          <input name="businessName" required />
        </label>
        <label>
          Category
          <select name="categoryCode" defaultValue="HOTEL_STAY">
            <option value="HOTEL_STAY">Hotels</option>
            <option value="RESTAURANT_TABLE">Restaurants</option>
            <option value="SALON_APPOINTMENT">Salon &amp; Spa</option>
          </select>
        </label>
        <label>
          Contact Name
          <input name="contactName" required />
        </label>
        <label>
          Contact Phone (E.164)
          <input name="contactPhone" placeholder="+919800000001" required />
        </label>
        <label>
          City
          <input name="city" defaultValue="Patna, Bihar" required />
        </label>
        <button className="bk-btn bk-btn--primary" type="submit" disabled={busy}>
          Create Lead
        </button>
      </form>

      <div className="bk-admin-card">
        <div className="bk-admin-row-actions" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
          <label>
            Filter Stage{' '}
            <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} style={{ minHeight: '44px' }}>
              <option value="">All stages</option>
              {LEAD_STAGES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <button type="button" className="bk-btn bk-btn--secondary" onClick={() => void load()}>
            Refresh
          </button>
        </div>

        {notice && <p role="status">{notice}</p>}

        <table className="bk-table">
          <thead>
            <tr>
              <th>Ref</th>
              <th>Business</th>
              <th>Category</th>
              <th>City</th>
              <th>Stage</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((lead) => (
              <tr key={lead.id}>
                <td data-label="Ref">{lead.lead_ref}</td>
                <td data-label="Business">{lead.business_name}</td>
                <td data-label="Category">{lead.category_code}</td>
                <td data-label="City">{lead.city}</td>
                <td data-label="Stage">
                  <StatusBadge
                    tone={lead.stage === 'LIVE' ? 'confirmed' : 'requested'}
                    label={lead.stage}
                  />
                </td>
                <td data-label="Actions">
                  <div className="bk-admin-row-actions">
                    <select
                      aria-label={`Change stage for ${lead.business_name}`}
                      value={lead.stage}
                      onChange={(e) => void advanceStage(lead, e.target.value)}
                      style={{ minHeight: '44px' }}
                    >
                      {LEAD_STAGES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    {!lead.converted_provider_id && (
                      <button
                        type="button"
                        className="bk-btn bk-btn--primary"
                        onClick={() => void convertLead(lead)}
                      >
                        Convert
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {leads.length === 0 && (
              <tr>
                <td colSpan={6}>No leads found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
