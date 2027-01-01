export function Avatar({
  name,
  specialty,
}: {
  name: string;
  specialty: string;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toUpperCase();
  return (
    <span className="avatar" data-specialty={specialty} aria-hidden="true">
      <bdi>{initials}</bdi>
    </span>
  );
}
