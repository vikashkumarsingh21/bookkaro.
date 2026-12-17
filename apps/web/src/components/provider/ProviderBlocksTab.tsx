'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAdminApi } from '../admin/useAdminApi';

interface BlockRow {
  id: string;
  block_ref: string;
  category_code: string;
  reason: string;
  released_at: string | null;
  created_at: string;
}

export function ProviderBlocksTab({
  providerId,
  branchId,
  primaryCategory,
}: {
  providerId: string;
  branchId: string;
  primaryCategory: 'HOTEL_STAY' | 'RESTAURANT_TABLE' | 'SALON_APPOINTMENT';
}) {
  const { request } = useAdminApi();
  const [blocks, setBlocks] = useState<BlockRow[]>([]);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await request<{ blocks: BlockRow[] }>(
      `/providers/${providerId}/branches/${branchId}/blocks`,
    );
    if (res.ok) setBlocks(res.data.blocks);
    else setNotice(res.error.message);
  }, [branchId, providerId, request]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createBlock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setNotice('');
    const body =
      primaryCategory === 'HOTEL_STAY'
        ? {
            categoryCode: 'HOTEL_STAY',
            roomTypeId: String(form.get('targetId') ?? ''),
            checkInDate: String(form.get('checkInDate') ?? ''),
            checkOutDate: String(form.get('checkOutDate') ?? ''),
            units: Number(form.get('units') ?? 1),
            reason: String(form.get('reason') ?? ''),
          }
        : {
            categoryCode: primaryCategory,
            capacityUnitId: String(form.get('targetId') ?? ''),
            startsAt: new Date(String(form.get('startsAt') ?? '')).toISOString(),
            endsAt: new Date(String(form.get('endsAt') ?? '')).toISOString(),
            reason: String(form.get('reason') ?? ''),
          };

    const res = await request(`/providers/${providerId}/branches/${branchId}/blocks`, {
      method: 'POST',
      body,
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    e.currentTarget.reset();
    setNotice('Manual block created in authoritative inventory.');
    await load();
  }

  async function releaseBlock(blockId: string) {
    setNotice('');
    const res = await request(
      `/providers/${providerId}/branches/${branchId}/blocks/${blockId}/release`,
      { method: 'POST' },
    );
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Block released.');
    await load();
  }

  return (
    <section aria-labelledby="provider-blocks-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="provider-blocks-heading" style={{ margin: 0 }}>
        Manual Blocks &amp; Walk-In Sync
      </h2>
      {notice && <p role="status">{notice}</p>}

      <form className="bk-live-form" onSubmit={(e) => void createBlock(e)}>
        <h3 style={{ margin: 0 }}>Create Off-Platform / Walk-In Block</h3>
        <label>
          {primaryCategory === 'HOTEL_STAY' ? 'Room Type ID' : 'Table / Staff Unit ID'}
          <input name="targetId" required />
        </label>
        {primaryCategory === 'HOTEL_STAY' ? (
          <>
            <label>
              Check-in Date
              <input name="checkInDate" type="date" required />
            </label>
            <label>
              Check-out Date
              <input name="checkOutDate" type="date" required />
            </label>
            <label>
              Rooms to Block
              <input name="units" type="number" min="1" defaultValue="1" required />
            </label>
          </>
        ) : (
          <>
            <label>
              Start (Local)
              <input name="startsAt" type="datetime-local" required />
            </label>
            <label>
              End (Local)
              <input name="endsAt" type="datetime-local" required />
            </label>
          </>
        )}
        <label>
          Reason
          <input name="reason" placeholder="Walk-in / phone booking / maintenance" required />
        </label>
        <button className="bk-btn bk-btn--primary" type="submit">
          Create Block
        </button>
      </form>

      <div className="bk-admin-card">
        <table className="bk-table">
          <thead>
            <tr>
              <th>Ref</th>
              <th>Category</th>
              <th>Reason</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {blocks.map((b) => (
              <tr key={b.id}>
                <td data-label="Ref">{b.block_ref}</td>
                <td data-label="Category">{b.category_code}</td>
                <td data-label="Reason">{b.reason}</td>
                <td data-label="Status">{b.released_at ? 'Released' : 'Active'}</td>
                <td data-label="Action">
                  {!b.released_at && (
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void releaseBlock(b.id)}
                    >
                      Release
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {blocks.length === 0 && (
              <tr>
                <td colSpan={5}>No manual blocks recorded.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
