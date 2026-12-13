import type { ReactNode } from 'react';
import { Button } from './Button.js';

export interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function Dialog({ open, title, onClose, children }: DialogProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bk-dialog-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        backgroundColor: 'rgba(35, 41, 35, 0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        style={{
          backgroundColor: 'var(--bk-surface)',
          border: '1px solid var(--bk-divider)',
          borderRadius: 'var(--bk-radius-md)',
          boxShadow: 'var(--bk-shadow-layer)',
          width: '100%',
          maxWidth: '560px',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '24px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <h2 id="bk-dialog-title" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>
            {title}
          </h2>
          <Button variant="secondary" onClick={onClose} aria-label="Close dialog">
            Close
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div
      aria-hidden="true"
      style={{
        backgroundColor: 'var(--bk-surface)',
        border: '1px solid var(--bk-divider)',
        borderRadius: 'var(--bk-radius-md)',
        overflow: 'hidden',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      <div className="bk-skeleton" style={{ height: '160px', width: '100%' }} />
      <div className="bk-skeleton" style={{ height: '20px', width: '70%' }} />
      <div className="bk-skeleton" style={{ height: '16px', width: '90%' }} />
      <div className="bk-skeleton" style={{ height: '44px', width: '120px', marginTop: '8px' }} />
    </div>
  );
}

export interface ErrorStateProps {
  title: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export function ErrorState({ title, message, retryLabel = 'Try again', onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      style={{
        backgroundColor: 'var(--bk-status-error-bg)',
        border: '1px solid var(--bk-status-error-border)',
        borderRadius: 'var(--bk-radius-md)',
        padding: '20px',
        color: 'var(--bk-status-error-fg)',
      }}
    >
      <h3 style={{ margin: '0 0 6px', fontSize: '1.0625rem', fontWeight: 700 }}>{title}</h3>
      <p style={{ margin: '0 0 12px', fontSize: '0.9375rem' }}>{message}</p>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
