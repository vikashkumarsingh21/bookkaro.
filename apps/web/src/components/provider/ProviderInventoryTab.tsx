'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatInrFromPaise } from '@bookkaro/contracts';
import { useAdminApi } from '../admin/useAdminApi';

interface CatalogueState {
  policies: Array<{ id: string; category_code: string; version: number; status: string }>;
  hotelRoomTypes: Array<{ id: string; name: string; max_adults: number; max_children: number; status: string }>;
  hotelRatePlans: Array<{ id: string; room_type_id: string; version: number; nightly_rate_minor: string; status: string }>;
  hotelStock: Array<{ room_type_id: string; stay_date: string; total_units: number; allocated_units: number; version: number }>;
  restaurantTables: Array<{ id: string; table_code: string; label: string; seating_capacity: number; seating_zone: string }>;
  restaurantSessions: Array<{ id: string; label: string; window_start: string; window_end: string; duration_minutes: number; turnover_minutes: number }>;
  salonServices: Array<{ id: string; title: string; duration_minutes: number; buffer_before_minutes: number; buffer_after_minutes: number; price_minor: string }>;
  salonStaff: Array<{ id: string; label: string; status: string }>;
  calendarRules: Array<{ id: string; rule_kind: string; exception_date: string | null; local_start: string | null; local_end: string | null }>;
}

export function ProviderInventoryTab({
  providerId,
  branchId,
  primaryCategory,
}: {
  providerId: string;
  branchId: string;
  primaryCategory: 'HOTEL_STAY' | 'RESTAURANT_TABLE' | 'SALON_APPOINTMENT';
}) {
  const { request } = useAdminApi();
  const [cat, setCat] = useState<CatalogueState | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await request<CatalogueState>(
      `/providers/${providerId}/branches/${branchId}/catalogue`,
    );
    if (res.ok) setCat(res.data);
    else setNotice(res.error.message);
  }, [branchId, providerId, request]);

  useEffect(() => {
    void load();
  }, [load]);

  const policyId = cat?.policies.find((p) => p.category_code === primaryCategory)?.id ?? cat?.policies[0]?.id ?? '';

  async function saveHotelStock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const roomTypeId = String(form.get('roomTypeId') ?? '');
    const stayDate = String(form.get('stayDate') ?? '');
    const totalUnits = Number(form.get('totalUnits') ?? 0);
    setNotice('');
    const res = await request(
      `/providers/${providerId}/branches/${branchId}/hotel/room-types/${roomTypeId}/stock`,
      {
        method: 'PUT',
        body: { entries: [{ stayDate, totalUnits }] },
      },
    );
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Hotel nightly stock updated.');
    await load();
  }

  async function addRestaurantTable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setNotice('');
    const res = await request(`/providers/${providerId}/branches/${branchId}/restaurant/tables`, {
      method: 'POST',
      body: {
        tableCode: String(form.get('tableCode') ?? ''),
        label: String(form.get('label') ?? ''),
        seatingCapacity: Number(form.get('seatingCapacity') ?? 2),
        seatingZone: String(form.get('seatingZone') ?? 'Main hall'),
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    e.currentTarget.reset();
    setNotice('Physical table added.');
    await load();
  }

  async function addSalonService(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setNotice('');
    const res = await request(`/providers/${providerId}/branches/${branchId}/salon/services`, {
      method: 'POST',
      body: {
        title: String(form.get('title') ?? ''),
        durationMinutes: Number(form.get('durationMinutes') ?? 45),
        bufferBeforeMinutes: Number(form.get('bufferBefore') ?? 0),
        bufferAfterMinutes: Number(form.get('bufferAfter') ?? 15),
        priceMinor: Math.round(Number(form.get('priceRupees') ?? 0) * 100),
        policyVersionId: policyId,
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    e.currentTarget.reset();
    setNotice('Salon service added.');
    await load();
  }

  async function addCalendarRule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setNotice('');
    const res = await request(`/providers/${providerId}/branches/${branchId}/salon/calendar-rules`, {
      method: 'POST',
      body: {
        capacityUnitId: String(form.get('staffId') ?? '') || undefined,
        ruleKind: String(form.get('ruleKind') ?? 'CLOSURE'),
        exceptionDate: String(form.get('exceptionDate') ?? '') || undefined,
        localStart: String(form.get('localStart') ?? '') || undefined,
        localEnd: String(form.get('localEnd') ?? '') || undefined,
        reason: String(form.get('reason') ?? ''),
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Calendar rule saved.');
    await load();
  }

  return (
    <section aria-labelledby="provider-inventory-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="provider-inventory-heading" style={{ margin: 0 }}>
        Category Inventory &amp; Offerings ({primaryCategory.replaceAll('_', ' ')})
      </h2>
      {notice && <p role="status">{notice}</p>}

      {primaryCategory === 'HOTEL_STAY' && cat && (
        <>
          <form className="bk-live-form" onSubmit={(e) => void saveHotelStock(e)}>
            <h3 style={{ margin: 0 }}>Update Nightly Stock (Local Date)</h3>
            <label>
              Room Type
              <select name="roomTypeId" required>
                {cat.hotelRoomTypes.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </label>
            <label>
              Stay Date (YYYY-MM-DD)
              <input name="stayDate" type="date" required />
            </label>
            <label>
              Total Saleable Rooms
              <input name="totalUnits" type="number" min="0" required />
            </label>
            <button className="bk-btn bk-btn--primary" type="submit">
              Save Nightly Stock
            </button>
          </form>

          <div className="bk-admin-card">
            <h3 style={{ marginTop: 0 }}>Upcoming Nightly Inventory</h3>
            <table className="bk-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Total</th>
                  <th>Allocated</th>
                  <th>Available</th>
                </tr>
              </thead>
              <tbody>
                {cat.hotelStock.map((s, idx) => (
                  <tr key={`${s.room_type_id}-${s.stay_date}-${String(idx)}`}>
                    <td data-label="Date">{String(s.stay_date).slice(0, 10)}</td>
                    <td data-label="Total">{s.total_units}</td>
                    <td data-label="Allocated">{s.allocated_units}</td>
                    <td data-label="Available">{s.total_units - s.allocated_units}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {primaryCategory === 'RESTAURANT_TABLE' && cat && (
        <>
          <form className="bk-live-form" onSubmit={(e) => void addRestaurantTable(e)}>
            <h3 style={{ margin: 0 }}>Add Physical Table (No Summing)</h3>
            <label>
              Table Code
              <input name="tableCode" placeholder="T-01" required />
            </label>
            <label>
              Label
              <input name="label" placeholder="Window 4-top" required />
            </label>
            <label>
              Seat Capacity
              <input name="seatingCapacity" type="number" min="1" defaultValue="4" required />
            </label>
            <label>
              Seating Zone
              <input name="seatingZone" defaultValue="Indoor" required />
            </label>
            <button className="bk-btn bk-btn--primary" type="submit">
              Add Table
            </button>
          </form>

          <div className="bk-admin-card">
            <h3 style={{ marginTop: 0 }}>Tables ({cat.restaurantTables.length}) &amp; Sessions ({cat.restaurantSessions.length})</h3>
            <table className="bk-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Label</th>
                  <th>Capacity</th>
                  <th>Zone</th>
                </tr>
              </thead>
              <tbody>
                {cat.restaurantTables.map((t) => (
                  <tr key={t.id}>
                    <td data-label="Code">{t.table_code}</td>
                    <td data-label="Label">{t.label}</td>
                    <td data-label="Capacity">{t.seating_capacity} seats</td>
                    <td data-label="Zone">{t.seating_zone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {primaryCategory === 'SALON_APPOINTMENT' && cat && (
        <>
          <form className="bk-live-form" onSubmit={(e) => void addSalonService(e)}>
            <h3 style={{ margin: 0 }}>Add Salon Service</h3>
            <label>
              Title
              <input name="title" required />
            </label>
            <label>
              Duration (minutes)
              <input name="durationMinutes" type="number" min="15" defaultValue="45" required />
            </label>
            <label>
              Before / After Buffer (minutes)
              <input name="bufferAfter" type="number" min="0" defaultValue="15" required />
            </label>
            <label>
              Price (INR)
              <input name="priceRupees" type="number" min="1" required />
            </label>
            <button className="bk-btn bk-btn--primary" type="submit" disabled={!policyId}>
              Add Service
            </button>
          </form>

          <form className="bk-live-form" onSubmit={(e) => void addCalendarRule(e)}>
            <h3 style={{ margin: 0 }}>Add Shift / Break / Closure Rule</h3>
            <label>
              Staff Member (optional)
              <select name="staffId">
                <option value="">Branch-wide</option>
                {cat.salonStaff.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
            <label>
              Rule Kind
              <select name="ruleKind" defaultValue="BREAK">
                <option value="WEEKLY_SHIFT">Weekly Shift</option>
                <option value="BREAK">Break</option>
                <option value="CLOSURE">Closure</option>
                <option value="STAFF_LEAVE">Staff Leave</option>
              </select>
            </label>
            <label>
              Exception Date (optional)
              <input name="exceptionDate" type="date" />
            </label>
            <label>
              Local Start (HH:MM)
              <input name="localStart" placeholder="13:00" />
            </label>
            <label>
              Local End (HH:MM)
              <input name="localEnd" placeholder="14:00" />
            </label>
            <label>
              Reason
              <input name="reason" required />
            </label>
            <button className="bk-btn bk-btn--secondary" type="submit">
              Save Calendar Rule
            </button>
          </form>

          <div className="bk-admin-card">
            <h3 style={{ marginTop: 0 }}>Services ({cat.salonServices.length}) &amp; Staff ({cat.salonStaff.length})</h3>
            <table className="bk-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Duration + Buffer</th>
                  <th>Price</th>
                </tr>
              </thead>
              <tbody>
                {cat.salonServices.map((s) => (
                  <tr key={s.id}>
                    <td data-label="Service">{s.title}</td>
                    <td data-label="Duration">
                      {s.duration_minutes}m (+{s.buffer_before_minutes}/{s.buffer_after_minutes}m)
                    </td>
                    <td data-label="Price" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatInrFromPaise(Number(s.price_minor))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
