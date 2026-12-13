import { Button } from './Button.js';

export interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}

export function EmptyState({ title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div
      role="status"
      style={{
        backgroundColor: 'var(--bk-surface)',
        border: '1px solid var(--bk-divider)',
        borderRadius: 'var(--bk-radius-md)',
        padding: '32px 24px',
        textAlign: 'center',
        maxWidth: '560px',
        margin: '0 auto',
      }}
    >
      <h3 style={{ margin: '0 0 8px', fontSize: '1.125rem', color: 'var(--bk-text)' }}>{title}</h3>
      <p style={{ margin: '0 0 20px', color: 'var(--bk-text-secondary)', fontSize: '0.9375rem' }}>
        {description}
      </p>
      <Button variant="secondary" onClick={onAction}>
        {actionLabel}
      </Button>
    </div>
  );
}
