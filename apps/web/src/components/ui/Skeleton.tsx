import type { ReactNode } from 'react';

export function Skeleton({
  className = '',
  height,
  width,
}: {
  className?: string;
  height?: number | string;
  width?: number | string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`cf-skeleton${className ? ` ${className}` : ''}`}
      style={{ height, width }}
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actions,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="cf-empty">
      <div className="cf-empty-icon" aria-hidden="true">
        {icon}
      </div>
      <h3 className="cf-empty-title">{title}</h3>
      {description && <p className="cf-empty-desc">{description}</p>}
      {actions && <div className="cf-empty-actions">{actions}</div>}
    </div>
  );
}
