import type { ReactNode } from 'react';

export function StatCard({
  label,
  value,
  sublabel,
  icon,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: ReactNode;
  tone?: 'default' | 'teal' | 'blue' | 'navy';
}) {
  return (
    <div className={`cf-stat cf-stat-${tone}`}>
      <div className="cf-stat-top">
        <span className="cf-stat-label">{label}</span>
        {icon && <span className="cf-stat-icon" aria-hidden="true">{icon}</span>}
      </div>
      <div className="cf-stat-value">
        <bdi>{value}</bdi>
      </div>
      {sublabel && <p className="cf-stat-sub">{sublabel}</p>}
    </div>
  );
}
