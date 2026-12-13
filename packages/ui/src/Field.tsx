import type { InputHTMLAttributes, SelectHTMLAttributes, ReactNode } from 'react';

export interface InputFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
}

export function InputField({ id, label, hint, error, className = '', ...rest }: InputFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="bk-field">
      <label htmlFor={id} className="bk-field__label">
        {label}
      </label>
      <input
        id={id}
        className={`bk-input ${className}`.trim()}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
      {hint ? (
        <span id={hintId} className="bk-field__hint">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} role="alert" className="bk-field__error">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export function SelectField({
  id,
  label,
  hint,
  error,
  className = '',
  children,
  ...rest
}: SelectFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="bk-field">
      <label htmlFor={id} className="bk-field__label">
        {label}
      </label>
      <select
        id={id}
        className={`bk-select ${className}`.trim()}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        {...rest}
      >
        {children}
      </select>
      {hint ? (
        <span id={hintId} className="bk-field__hint">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} role="alert" className="bk-field__error">
          {error}
        </span>
      ) : null}
    </div>
  );
}
