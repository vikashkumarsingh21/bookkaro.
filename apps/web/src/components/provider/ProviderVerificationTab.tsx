'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { StatusBadge } from '@bookkaro/ui';
import { useAdminApi } from '../admin/useAdminApi';

interface DocRow {
  id: string;
  document_type: string;
  upload_status: string;
  review_status: string;
  review_reason: string | null;
}

interface ReadinessData {
  ready: boolean;
  checks?: Array<{ code: string; passed: boolean; message: string }>;
}

export function ProviderVerificationTab({
  providerId,
  providerStatus,
  verificationStatus,
  rejectionReason,
}: {
  providerId: string;
  providerStatus?: string;
  verificationStatus?: string;
  rejectionReason?: string | null;
}) {
  const { request } = useAdminApi();
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [readiness, setReadiness] = useState<ReadinessData | null>(null);
  const [providerVersion, setProviderVersion] = useState(1);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const [provRes, docRes, readyRes] = await Promise.all([
      request<{ provider: { version: number } }>(`/providers/${providerId}`),
      request<{ documents: DocRow[] }>(`/providers/${providerId}/documents`),
      request<ReadinessData>(`/providers/${providerId}/readiness`),
    ]);
    if (provRes.ok) setProviderVersion(provRes.data.provider.version);
    if (docRes.ok) setDocs(docRes.data.documents);
    if (readyRes.ok) setReadiness(readyRes.data);
  }, [providerId, request]);

  useEffect(() => {
    void load();
  }, [load]);

  async function registerDocument(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get('file') as File | null;
    if (!file || file.size === 0) {
      setNotice('Select a PDF, PNG, or JPEG file.');
      return;
    }
    setNotice('');
    const intent = await request<{ documentId: string; uploadUrl: string }>(
      `/providers/${providerId}/documents/upload-intent`,
      {
        method: 'POST',
        body: {
          documentType: String(form.get('documentType') ?? 'BUSINESS_LICENCE'),
          mimeType: file.type || 'application/pdf',
          sizeBytes: file.size,
          fileName: file.name,
        },
      },
    );
    if (!intent.ok) {
      setNotice(intent.error.message);
      return;
    }

    const uploadRes = await fetch(intent.data.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'application/pdf' },
      body: file,
    });
    if (!uploadRes.ok) {
      setNotice('Private storage upload failed.');
      return;
    }

    const complete = await request(
      `/providers/${providerId}/documents/${intent.data.documentId}/complete`,
      { method: 'POST' },
    );
    if (!complete.ok) {
      setNotice(complete.error.message);
      return;
    }
    e.currentTarget.reset();
    setNotice('Private verification document uploaded and scanned.');
    await load();
  }

  async function submitVerification() {
    setNotice('');
    const res = await request(`/providers/${providerId}/verification/submit`, {
      method: 'POST',
      body: { expectedVersion: providerVersion },
    });
    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    setNotice('Submitted for Trust verification review.');
    await load();
  }

  return (
    <section aria-labelledby="provider-verify-heading" style={{ display: 'grid', gap: '1rem' }}>
      <h2 id="provider-verify-heading" style={{ margin: 0 }}>
        Onboarding &amp; KYC Verification
      </h2>
      {(providerStatus || verificationStatus) && (
        <div className="bk-admin-card" style={{ display: 'grid', gap: '0.45rem' }}>
          <div className="bk-admin-row-actions">
            <StatusBadge
              tone={
                providerStatus === 'APPROVED' || providerStatus === 'PUBLISHED'
                  ? 'confirmed'
                  : providerStatus === 'REJECTED' || providerStatus === 'SUSPENDED'
                    ? 'error'
                    : 'requested'
              }
              label={`Provider: ${providerStatus ?? 'DRAFT'}`}
            />
            <StatusBadge
              tone={verificationStatus === 'APPROVED' ? 'confirmed' : 'requested'}
              label={`Verification: ${verificationStatus ?? 'NOT_SUBMITTED'}`}
            />
          </div>
          {rejectionReason && (
            <p role="alert" style={{ margin: 0 }}>
              Reviewer feedback: {rejectionReason}
            </p>
          )}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}

      {readiness && (
        <div className="bk-admin-card" style={{ display: 'grid', gap: '0.6rem' }}>
          <div className="bk-admin-row-actions" style={{ justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0 }}>Readiness Checklist</h3>
            <StatusBadge
              tone={readiness.ready ? 'confirmed' : 'requested'}
              label={readiness.ready ? 'Ready for Publication' : 'Checks Pending'}
            />
          </div>
          {readiness.checks?.map((c) => (
            <p key={c.code} style={{ margin: 0 }}>
              <strong>{c.passed ? '[PASS]' : '[PENDING]'}</strong> {c.message}
            </p>
          ))}
          <div>
            <button
              type="button"
              className="bk-btn bk-btn--primary"
              onClick={() => void submitVerification()}
            >
              Submit for Verification
            </button>
          </div>
        </div>
      )}

      <form className="bk-live-form" onSubmit={(e) => void registerDocument(e)}>
        <h3 style={{ margin: 0 }}>Upload Private KYC Document (Max 10 MiB)</h3>
        <label>
          Document Type
          <select name="documentType" defaultValue="BUSINESS_LICENCE">
            <option value="BUSINESS_LICENCE">Business / Trade Licence</option>
            <option value="ADDRESS_PROOF">Branch Address Proof</option>
            <option value="FSSAI_LICENCE">FSSAI Licence (Restaurants)</option>
            <option value="IDENTITY_PROOF">Owner Identity Proof</option>
          </select>
        </label>
        <label>
          File (PDF, JPEG, PNG)
          <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required />
        </label>
        <button className="bk-btn bk-btn--primary" type="submit">
          Upload to Private Bucket
        </button>
      </form>

      <div className="bk-admin-card">
        <h3 style={{ marginTop: 0 }}>Uploaded Verification Evidence ({docs.length})</h3>
        <table className="bk-table">
          <thead>
            <tr>
              <th>Type</th>
              <th>Upload Status</th>
              <th>Review Status</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id}>
                <td data-label="Type">{d.document_type}</td>
                <td data-label="Upload">{d.upload_status}</td>
                <td data-label="Review">{d.review_status}</td>
                <td data-label="Reason">{d.review_reason ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
