'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { StatusBadge } from '@bookkaro/ui';

export function RouteErrorView({
  error,
  reset,
  title = 'Something went wrong',
}: {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
}) {
  const correlationId = error.digest ?? 'bk-err-local';

  useEffect(() => {
    console.error(
      JSON.stringify({
        event: 'web.route.error',
        correlationId,
        message: error.message,
      }),
    );
  }, [correlationId, error.message]);

  return (
    <main
      id="main-content"
      style={{
        maxWidth: '40rem',
        margin: '40px auto',
        padding: '0 16px',
      }}
    >
      <article
        role="alert"
        style={{
          backgroundColor: 'var(--bk-surface)',
          border: '1px solid var(--bk-divider)',
          borderRadius: 'var(--bk-radius-md)',
          padding: '24px',
          display: 'grid',
          gap: '12px',
        }}
      >
        <div>
          <StatusBadge tone="error" label="Recoverable Error" />
        </div>
        <h1 style={{ margin: 0, fontSize: '1.5rem', color: 'var(--bk-text)' }}>{title}</h1>
        <p style={{ margin: 0, color: 'var(--bk-text-secondary)' }}>
          We could not complete this view right now. Please try again or return to the home page.
        </p>
        <p
          style={{
            margin: 0,
            fontSize: '0.82rem',
            color: 'var(--bk-text-secondary)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          Correlation ID: <code>{correlationId}</code>
        </p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
          <button
            type="button"
            className="bk-btn bk-btn--primary"
            style={{ minHeight: '44px' }}
            onClick={() => reset()}
          >
            Try Again
          </button>
          <Link
            href="/"
            className="bk-btn bk-btn--secondary"
            style={{ minHeight: '44px', textDecoration: 'none' }}
          >
            Back to Home
          </Link>
        </div>
      </article>
    </main>
  );
}
