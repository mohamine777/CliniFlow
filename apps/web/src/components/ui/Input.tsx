import type { InputHTMLAttributes, ReactNode } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  icon?: ReactNode;
  endAdornment?: ReactNode;
}

export function Input({
  id,
  label,
  error,
  hint,
  icon,
  endAdornment,
  className = '',
  ...props
}: InputProps) {
  const errId = id && error ? `${id}-error` : undefined;
  const hintId = id && hint ? `${id}-hint` : undefined;

  return (
    <div className="cf-field">
      {label && (
        <label htmlFor={id} className="cf-label">
          {icon}
          <span>{label}</span>
        </label>
      )}
      <div className={`cf-input-wrap${endAdornment ? ' has-end' : ''}`}>
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={[errId, hintId].filter(Boolean).join(' ') || undefined}
          className={`cf-input${error ? ' is-error' : ''}${className ? ` ${className}` : ''}`}
          {...props}
        />
        {endAdornment && <div className="cf-input-end">{endAdornment}</div>}
      </div>
      {hint && !error && (
        <p id={hintId} className="cf-field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="cf-field-error">
          {error}
        </p>
      )}
    </div>
  );
}
