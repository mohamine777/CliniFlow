// Fine contours rendered locally, mirrored for right-to-left views.
export function Waves() {
  return (
    <svg
      viewBox="0 0 650 280"
      className="waves"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      {Array.from({ length: 46 }, (_, i) => (
        <path
          key={i}
          d={`M0 ${280 + i * 2} Q260 ${-20 + i * 7} 410 ${86 + i * 2.4} T690 ${-80 + i * 4}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.1"
        />
      ))}
    </svg>
  );
}
