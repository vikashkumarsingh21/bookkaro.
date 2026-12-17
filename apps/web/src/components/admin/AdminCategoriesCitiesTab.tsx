'use client';

import { useCallback, useEffect, useState } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from './useAdminApi';

interface CategoryRow {
  id: string;
  category_code: string;
  display_name: string;
  launch_enabled: boolean;
  version: number;
}

interface LocationRow {
  id: string;
  city_name: string;
  state_name: string;
  country_code: string;
  enabled: boolean;
  version: number;
}

const LAUNCH_CODES = new Set(['HOTEL_STAY', 'RESTAURANT_TABLE', 'SALON_APPOINTMENT']);

export function AdminCategoriesCitiesTab() {
  const { request } = useAdminApi();
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const [catRes, locRes] = await Promise.all([
      request<{ categories: CategoryRow[] }>('/ops/config/categories'),
      request<{ locations: LocationRow[] }>('/ops/config/locations'),
    ]);
    if (catRes.ok) setCategories(catRes.data.categories);
    else setNotice(catRes.error.message);
    if (locRes.ok) setLocations(locRes.data.locations);
    else setNotice(locRes.error.message);
  }, [request]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleLocation(loc: LocationRow) {
    setNotice('');
    const res = await request(`/ops/config/locations/${loc.id}`, {
      method: 'PATCH',
      body: { enabled: !loc.enabled, expectedVersion: loc.version },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice(`${loc.city_name} updated.`);
    await load();
  }

  return (
    <section aria-labelledby="admin-config-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="admin-config-heading" style={{ margin: 0 }}>
        Categories &amp; Supported Cities
      </h2>

      {notice && <p role="status">{notice}</p>}

      <div className="bk-admin-card">
        <h3 style={{ marginTop: 0 }}>Category Release Gates (SRS v1.1)</h3>
        <table className="bk-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Scope</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((cat) => {
              const isLaunch = LAUNCH_CODES.has(cat.category_code);
              return (
                <tr key={cat.id}>
                  <td data-label="Code">{cat.category_code}</td>
                  <td data-label="Name">{cat.display_name}</td>
                  <td data-label="Scope">{isLaunch ? 'MVP Launch' : 'Phase 3 (Locked)'}</td>
                  <td data-label="Status">
                    <StatusBadge
                      tone={isLaunch && cat.launch_enabled ? 'confirmed' : 'demo'}
                      label={isLaunch && cat.launch_enabled ? 'Active' : 'Locked (Phase 3)'}
                    />
                  </td>
                </tr>
              );
            })}
            {categories.length === 0 && (
              <tr>
                <td colSpan={4}>No category versions configured.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="bk-admin-card">
        <h3 style={{ marginTop: 0 }}>Supported Locations</h3>
        <table className="bk-table">
          <thead>
            <tr>
              <th>City</th>
              <th>State</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {locations.map((loc) => (
              <tr key={loc.id}>
                <td data-label="City">{loc.city_name}</td>
                <td data-label="State">{loc.state_name}</td>
                <td data-label="Status">
                  <StatusBadge
                    tone={loc.enabled ? 'confirmed' : 'error'}
                    label={loc.enabled ? 'Enabled' : 'Disabled'}
                  />
                </td>
                <td data-label="Action">
                  <button
                    type="button"
                    className="bk-btn bk-btn--secondary"
                    onClick={() => void toggleLocation(loc)}
                  >
                    {loc.enabled ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
            {locations.length === 0 && (
              <tr>
                <td colSpan={4}>No supported locations configured.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
