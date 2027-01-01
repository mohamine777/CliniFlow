import type { Locale } from '@cliniflow/contracts';

// Only the three existing destinations may be supplied to the client router.
// The pathname must have an exact, unencoded ASCII structure; query and hash are
// preserved as data, not decoded into path segments.
export function safeLoginNext(value: string | null, locale: Locale): string | null {
  if (!value || value.length > 2048 || value.includes('\\') || Array.from(value).some(c => c.charCodeAt(0) <= 32 || c.charCodeAt(0) === 127)) return null;
  const rawPath = value.split(/[?#]/,1)[0] ?? '';
  const expected = new RegExp('^/'+locale+'/(?:visits|admin|affiliations/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/?$');
  if (!expected.test(rawPath)) return null;
  const origin = 'https://cliniflow.invalid';
  try {
    const parsed = new URL(value,origin);
    if (parsed.origin !== origin || parsed.pathname !== rawPath) return null;
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return null;
  }
}
