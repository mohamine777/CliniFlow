export type BadgeTone = 'teal' | 'blue' | 'success' | 'warning' | 'danger' | 'neutral';

const STATUS_TONES: Record<string, BadgeTone> = {
  confirmed: 'teal',
  active: 'success',
  published: 'success',
  completed: 'success',
  available: 'success',
  approved: 'success',
  waiting: 'blue',
  called: 'blue',
  consulting: 'teal',
  pending: 'warning',
  draft: 'warning',
  delayed: 'warning',
  break: 'warning',
  requested: 'warning',
  operating: 'blue',
  canceled: 'danger',
  suspended: 'danger',
  no_show: 'danger',
  declined: 'danger',
  revoked: 'danger',
  moved: 'neutral',
  off: 'neutral',
  new: 'blue',
  operational: 'teal',
};

export function StatusBadge({
  status,
  label,
  tone,
  dot = true,
}: {
  status?: string;
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
}) {
  const resolved = tone ?? (status ? (STATUS_TONES[status] ?? 'neutral') : 'neutral');
  return (
    <span className={`cf-badge cf-badge-${resolved}`}>
      {dot && <span className="cf-badge-dot" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}
