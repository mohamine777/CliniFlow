import type { ReactNode, SelectHTMLAttributes } from 'react';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  icon?: ReactNode;
  children: ReactNode;
}

export function Select({
  id,
  label,
  error,
  icon,
  className = '',
  children,
  ...props
}: SelectProps) {
  return (
    <div className="cf-field">
      {label && (
        <label htmlFor={id} className="cf-label">
          {icon}
          <span>{label}</span>
        </label>
      )}
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        className={`cf-input cf-select${error ? ' is-error' : ''}${className ? ` ${className}` : ''}`}
        {...props}
      >
        {children}
      </select>
      {error && (
        <p role="alert" className="cf-field-error">
          {error}
        </p>
      )}
    </div>
  );
}
