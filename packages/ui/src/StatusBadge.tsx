export type StatusTone = 'requested' | 'confirmed' | 'error' | 'demo';

export interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
  className?: string;
}

const TONE_ICON: Record<StatusTone, string> = {
  requested: '◷',
  confirmed: '✓',
  error: '!',
  demo: '◈',
};

export function StatusBadge({ tone, label, className = '' }: StatusBadgeProps) {
  return (
    <span className={`bk-badge bk-badge--${tone} ${className}`.trim()}>
      <span aria-hidden="true" style={{ fontSize: '0.8em', lineHeight: 1 }}>
        {TONE_ICON[tone]}
      </span>
      <span>{label}</span>
    </span>
  );
}
