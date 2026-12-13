import { Button } from './Button.js';

export interface CounterControlProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (nextValue: number) => void;
  hint?: string;
}

export function CounterControl({
  id,
  label,
  value,
  min,
  max,
  onChange,
  hint,
}: CounterControlProps) {
  return (
    <div className="bk-field">
      <span id={`${id}-label`} className="bk-field__label">
        {label}
      </span>
      <div
        role="group"
        aria-labelledby={`${id}-label`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          minHeight: '44px',
          padding: '4px 8px',
          border: '1px solid var(--bk-input-border)',
          borderRadius: 'var(--bk-radius-sm)',
          backgroundColor: 'var(--bk-surface)',
        }}
      >
        <Button
          variant="ghost"
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          style={{ minWidth: '40px', padding: '6px 10px' }}
        >
          −
        </Button>
        <span
          aria-live="polite"
          style={{ fontWeight: 700, minWidth: '28px', textAlign: 'center' }}
        >
          {value}
        </span>
        <Button
          variant="ghost"
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          style={{ minWidth: '40px', padding: '6px 10px' }}
        >
          +
        </Button>
      </div>
      {hint ? <span className="bk-field__hint">{hint}</span> : null}
    </div>
  );
}
