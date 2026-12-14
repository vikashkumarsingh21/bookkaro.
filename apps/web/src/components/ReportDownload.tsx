'use client';
import { useState, type FormEvent } from 'react';
import type { ExportReportKind } from '@bookkaro/contracts';
import { createSupabaseBrowserClient } from '../lib/supabase/client';
import { callDomainApi } from '../lib/api-client';

const labels: Record<ExportReportKind, string> = {
  BOOKING_OPERATIONS: 'Booking totals',
  FINANCE_SUMMARY: 'Invoice totals',
  CRM_LEADS: 'Lead stages',
  AUDIT_LOG: 'Audit event counts',
};
export function ReportDownload({
  kinds,
  providerId,
  branchId,
}: {
  kinds: ExportReportKind[];
  providerId?: string;
  branchId?: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = String(fields.get('from') ?? '');
    const through = String(fields.get('through') ?? '');
    if (from && through && from > through) {
      setNotice('End date must follow the start date.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const session = await createSupabaseBrowserClient()?.auth.getSession();
      const accessToken = session?.data.session?.access_token;
      if (!accessToken) {
        setNotice('Sign in again to download this report.');
        return;
      }
      const midnight = (date: string) => Date.parse(date + 'T00:00:00+05:30');
      const filters = {
        fromUtc: from ? new Date(midnight(from)).toISOString() : undefined,
        toUtc: through ? new Date(midnight(through) + 86400000).toISOString() : undefined,
      };
      const job = await callDomainApi<{ id: string }>('/ops/exports', {
        method: 'POST',
        accessToken,
        body: {
          reportKind: fields.get('kind'),
          providerId,
          branchId: branchId ?? undefined,
          filters,
        },
      });
      if (!job.ok) {
        setNotice(job.error.message);
        return;
      }
      const result = await callDomainApi<{ exportRef: string; csv: string }>(
        '/ops/exports/' + job.data.id + '/download',
        { accessToken },
      );
      if (!result.ok) {
        setNotice(result.error.message);
        return;
      }
      const url = URL.createObjectURL(
        new Blob([result.data.csv], { type: 'text/csv;charset=utf-8' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = result.data.exportRef + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Report downloaded.');
    } catch {
      setNotice('Could not download the report. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={download} className="bk-form">
      <h2>Export report</h2>
      <label>
        Report{' '}
        <select name="kind">
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {labels[kind]}
            </option>
          ))}
        </select>
      </label>
      <label>
        From (India time) <input name="from" type="date" />
      </label>
      <label>
        Through (India time) <input name="through" type="date" />
      </label>
      <button className="bk-btn bk-btn--secondary" type="submit" disabled={busy}>
        {busy ? 'Preparing report…' : 'Download CSV'}
      </button>
      <p role="status">{notice}</p>
    </form>
  );
}
