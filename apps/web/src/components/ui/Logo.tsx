import Link from 'next/link';

export function Logo({
  href,
  inverted = false,
  compact = false,
  badge,
}: {
  href?: string;
  inverted?: boolean;
  compact?: boolean;
  badge?: string;
}) {
  const inner = (
    <>
      <svg
        aria-hidden="true"
        width={compact ? 30 : 34}
        height={compact ? 30 : 34}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="cf-logo-mark"
      >
        <rect
          width="40"
          height="40"
          rx="10"
          fill={inverted ? '#20816D' : '#176B5B'}
        />
        <path
          d="M7 21h6.5l4.2-11.5 5.2 21 3.9-9.5H33"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className={`cf-logo-text${inverted ? ' is-inverted' : ''}`}>
        Clini<strong>Flow</strong>
      </span>
      {badge && !compact && (
        <span className={`cf-logo-badge${inverted ? ' is-inverted' : ''}`}>
          {badge}
        </span>
      )}
    </>
  );

  if (href) {
    return (
      <Link href={href} className="cf-logo" dir="ltr">
        {inner}
      </Link>
    );
  }
  return (
    <span className="cf-logo" dir="ltr">
      {inner}
    </span>
  );
}
