'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from './useAdminApi';

interface AuditRow {
  id: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  correlation_id: string;
  occurred_at: string;
}

interface ContentRow {
  id: string;
  slug: string;
  content_type: string;
  title: string;
  locale: string;
  status: string;
  version: number;
}

export function AdminAuditContentTab() {
  const { request } = useAdminApi();
  const [events, setEvents] = useState<AuditRow[]>([]);
  const [content, setContent] = useState<ContentRow[]>([]);
  const [providerFilter, setProviderFilter] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const auditPath = providerFilter.trim()
      ? `/audit-events?providerId=${encodeURIComponent(providerFilter.trim())}`
      : '/audit-events';
    const [auditRes, contentRes] = await Promise.all([
      request<{ events: AuditRow[] }>(auditPath),
      request<{ items: ContentRow[] }>('/ops/content'),
    ]);
    if (auditRes.ok) setEvents(auditRes.data.events);
    else setNotice(auditRes.error.message);
    if (contentRes.ok) setContent(contentRes.data.items);
  }, [providerFilter, request]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createDraftContent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setNotice('');
    const res = await request('/ops/content', {
      method: 'POST',
      body: {
        slug: String(form.get('slug') ?? ''),
        contentType: String(form.get('contentType') ?? 'HELP_ARTICLE'),
        title: String(form.get('title') ?? ''),
        bodyHtml: String(form.get('bodyHtml') ?? ''),
        locale: 'en-IN',
      },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    event.currentTarget.reset();
    setNotice('Editorial draft created.');
    await load();
  }

  async function publishContent(item: ContentRow) {
    setNotice('');
    const res = await request(`/ops/content/${item.id}/publish`, {
      method: 'POST',
      body: { expectedVersion: item.version },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice(`Published "${item.title}".`);
    await load();
  }

  return (
    <section aria-labelledby="admin-audit-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="admin-audit-heading" style={{ margin: 0 }}>
        Audit Logs &amp; Editorial Content
      </h2>

      {notice && <p role="status">{notice}</p>}

      <div className="bk-admin-card">
        <div className="bk-admin-row-actions" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
          <h3 style={{ margin: 0 }}>Append-Only Audit Trail</h3>
          <div className="bk-admin-row-actions">
            <input
              aria-label="Filter audit events by provider ID"
              placeholder="Optional Provider UUID"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              style={{ minHeight: '44px', padding: '0.5rem' }}
            />
            <button type="button" className="bk-btn bk-btn--secondary" onClick={() => void load()}>
              Filter
            </button>
          </div>
        </div>

        <table className="bk-table">
          <thead>
            <tr>
              <th>Occurred (UTC)</th>
              <th>Role</th>
              <th>Action</th>
              <th>Target</th>
              <th>Correlation ID</th>
            </tr>
          </thead>
          <tbody>
            {events.map((ev) => (
              <tr key={ev.id}>
                <td data-label="Occurred">{new Date(ev.occurred_at).toISOString()}</td>
                <td data-label="Role">{ev.actor_role}</td>
                <td data-label="Action">{ev.action}</td>
                <td data-label="Target">
                  {ev.target_type}:{ev.target_id.slice(0, 8)}
                </td>
                <td data-label="Correlation">{ev.correlation_id}</td>
              </tr>
            ))}
            {events.length === 0 && (
              <tr>
                <td colSpan={5}>No audit events found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <form className="bk-live-form" onSubmit={(e) => void createDraftContent(e)}>
        <h3 style={{ margin: 0 }}>New Editorial Content Draft</h3>
        <label>
          Slug
          <input name="slug" placeholder="patna-booking-guide" required />
        </label>
        <label>
          Type
          <select name="contentType" defaultValue="HELP_ARTICLE">
            <option value="HELP_ARTICLE">Help Article</option>
            <option value="CATEGORY_LANDING">Category Landing</option>
            <option value="PROMOTION">Promotion</option>
          </select>
        </label>
        <label>
          Title
          <input name="title" required />
        </label>
        <label>
          Body (sanitized HTML/text)
          <textarea name="bodyHtml" rows={3} required />
        </label>
        <button className="bk-btn bk-btn--primary" type="submit">
          Save Draft
        </button>
      </form>

      <div className="bk-admin-card">
        <h3 style={{ marginTop: 0 }}>Editorial Content ({content.length})</h3>
        <table className="bk-table">
          <thead>
            <tr>
              <th>Slug</th>
              <th>Title</th>
              <th>Type</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {content.map((item) => (
              <tr key={item.id}>
                <td data-label="Slug">{item.slug}</td>
                <td data-label="Title">{item.title}</td>
                <td data-label="Type">{item.content_type}</td>
                <td data-label="Status">
                  <StatusBadge
                    tone={item.status === 'PUBLISHED' ? 'confirmed' : 'requested'}
                    label={item.status}
                  />
                </td>
                <td data-label="Action">
                  {item.status !== 'PUBLISHED' && (
                    <button
                      type="button"
                      className="bk-btn bk-btn--primary"
                      onClick={() => void publishContent(item)}
                    >
                      Publish
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
