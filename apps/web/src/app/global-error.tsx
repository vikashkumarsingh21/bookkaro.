'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const correlationId = error.digest ?? 'bk-global-err';

  useEffect(() => {
    console.error(
      JSON.stringify({
        event: 'web.global.error',
        correlationId,
        message: error.message,
      }),
    );
  }, [correlationId, error.message]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          backgroundColor: '#F5F3EC',
          color: '#232923',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <main style={{ maxWidth: '38rem', margin: '64px auto', padding: '0 16px' }}>
          <article
            role="alert"
            style={{
              backgroundColor: '#FFFEFA',
              border: '1px solid #DCDDD3',
              borderRadius: '8px',
              padding: '24px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>BOOKKARO encountered an error</h1>
            <p style={{ margin: 0, color: '#5F685E' }}>
              Please try reloading this view. If the issue persists, share the correlation ID with
              support.
            </p>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#5F685E' }}>
              Correlation ID: <code>{correlationId}</code>
            </p>
            <div>
              <button
                type="button"
                onClick={() => reset()}
                style={{
                  minHeight: '44px',
                  padding: '0 18px',
                  backgroundColor: '#28523D',
                  color: '#FFFEFA',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Try Again
              </button>
            </div>
          </article>
        </main>
      </body>
    </html>
  );
}
