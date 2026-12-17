'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from '../admin/useAdminApi';

interface MembershipRow {
  id: string;
  user_id: string;
  branch_id: string | null;
  role: string;
  status: string;
}

interface BranchRow {
  id: string;
  branch_name: string;
  city: string;
  locality: string;
  timezone: string;
  status: string;
}

export function ProviderTeamBranchesTab({ providerId }: { providerId: string }) {
  const { request } = useAdminApi();
  const [memberships, setMemberships] = useState<MembershipRow[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [notice, setNotice] = useState('');
  const [inviteToken, setInviteToken] = useState('');

  const load = useCallback(async () => {
    const [memRes, brRes] = await Promise.all([
      request<{ memberships: MembershipRow[] }>(`/providers/${providerId}/memberships`),
      request<{ branches: BranchRow[] }>(`/providers/${providerId}/branches`),
    ]);
    if (memRes.ok) setMemberships(memRes.data.memberships);
    else setNotice(memRes.error.message);
    if (brRes.ok) setBranches(brRes.data.branches);
  }, [providerId, request]);

  useEffect(() => {
    void load();
  }, [load]);

  async function inviteStaff(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setNotice('');
    setInviteToken('');
    const res = await request<{ oneTimeToken: string; expiresAt: string }>(
      `/providers/${providerId}/invitations`,
      {
        method: 'POST',
        body: {
          branchId: String(form.get('branchId') ?? ''),
          role: String(form.get('role') ?? 'BRANCH_MANAGER'),
          intendedEmail: String(form.get('intendedEmail') ?? '') || undefined,
          intendedPhoneE164: String(form.get('intendedPhone') ?? '') || undefined,
        },
      },
    );
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    e.currentTarget.reset();
    setInviteToken(res.data.oneTimeToken);
    setNotice('Single-use 24h staff invitation created.');
    await load();
  }

  async function revokeMembership(membershipId: string) {
    setNotice('');
    const res = await request(`/providers/${providerId}/memberships/${membershipId}/revoke`, {
      method: 'POST',
      body: { reason: 'Revoked by provider owner' },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Membership revoked.');
    await load();
  }

  async function updateBranch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const branchId = String(form.get('branchId') ?? '');
    setNotice('');
    const res = await request(`/providers/${providerId}/branches/${branchId}`, {
      method: 'PATCH',
      body: {
        branchName: String(form.get('branchName') ?? '') || undefined,
        locality: String(form.get('locality') ?? '') || undefined,
        publicContactPhone: String(form.get('publicContactPhone') ?? '') || undefined,
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Branch details updated.');
    await load();
  }

  return (
    <section aria-labelledby="provider-team-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="provider-team-heading" style={{ margin: 0 }}>
        Team &amp; Branches
      </h2>
      {notice && <p role="status">{notice}</p>}
      {inviteToken && (
        <p className="bk-admin-card">
          One-time invitation token (share securely): <code>{inviteToken}</code>
        </p>
      )}

      <form className="bk-live-form" onSubmit={(e) => void inviteStaff(e)}>
        <h3 style={{ margin: 0 }}>Invite Branch Staff (Single-Use 24h)</h3>
        <label>
          Branch
          <select name="branchId" required>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.branch_name} ({b.locality})</option>
            ))}
          </select>
        </label>
        <label>
          Role
          <select name="role" defaultValue="BRANCH_MANAGER">
            <option value="BRANCH_MANAGER">Branch Manager / Receptionist</option>
            <option value="SERVICE_STAFF">Service Staff</option>
          </select>
        </label>
        <label>
          Staff Email (or Phone below)
          <input name="intendedEmail" type="email" />
        </label>
        <label>
          Staff Phone (E.164)
          <input name="intendedPhone" placeholder="+919800000002" />
        </label>
        <button className="bk-btn bk-btn--primary" type="submit">
          Send Invitation
        </button>
      </form>

      <div className="bk-admin-card">
        <h3 style={{ marginTop: 0 }}>Active &amp; Historical Memberships ({memberships.length})</h3>
        <table className="bk-table">
          <thead>
            <tr>
              <th>Role</th>
              <th>Branch</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {memberships.map((m) => (
              <tr key={m.id}>
                <td data-label="Role">{m.role.replaceAll('_', ' ')}</td>
                <td data-label="Branch">{m.branch_id ?? 'All branches'}</td>
                <td data-label="Status">
                  <StatusBadge
                    tone={m.status === 'ACTIVE' ? 'confirmed' : 'error'}
                    label={m.status}
                  />
                </td>
                <td data-label="Action">
                  {m.status === 'ACTIVE' && m.role !== 'PROVIDER_OWNER' && (
                    <button
                      type="button"
                      className="bk-btn bk-btn--secondary"
                      onClick={() => void revokeMembership(m.id)}
                    >
                      Revoke
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {branches.length > 0 && (
        <form className="bk-live-form" onSubmit={(e) => void updateBranch(e)}>
          <h3 style={{ margin: 0 }}>Edit Branch Details</h3>
          <label>
            Select Branch
            <select name="branchId" required>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.branch_name}</option>
              ))}
            </select>
          </label>
          <label>
            New Branch Name (optional)
            <input name="branchName" />
          </label>
          <label>
            New Locality (optional)
            <input name="locality" />
          </label>
          <label>
            Public Contact Phone (optional)
            <input name="publicContactPhone" />
          </label>
          <button className="bk-btn bk-btn--secondary" type="submit">
            Update Branch
          </button>
        </form>
      )}
    </section>
  );
}
