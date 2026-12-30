'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SUPPORTED_LOCALES, t, type Locale } from '@cliniflow/contracts';
import { useAuth } from './AuthProvider';

export function AppHeader({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { session, offline, logout } = useAuth();

  function switchLocale(next: Locale) {
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      segments[0] = next;
    } else {
      segments.push(next);
    }
    const qs = searchParams.toString();
    router.push(`/${segments.join('/')}${qs ? `?${qs}` : ''}`);
  }

  const nowTime = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 cf-btn-primary"
      >
        {t(locale, 'skipToContent')}
      </a>
      {offline && (
        <div
          role="alert"
          className="bg-[#fbecef] text-[#a12631] border-b border-[#a12631]/20 px-4 py-2 text-center text-sm font-semibold"
        >
          {t(locale, 'offline', { time: nowTime })}
        </div>
      )}
      <header className="bg-[var(--cf-surface)] border-b border-[var(--cf-border)]">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href={`/${locale}`}
              className="flex items-center gap-2 font-bold text-lg text-[var(--cf-text)] no-underline shrink-0"
            >
              <span
                aria-hidden="true"
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[var(--cf-action)] text-white font-bold"
              >
                +
              </span>
              <span>{t(locale, 'brand')}</span>
            </Link>
            <span className="hidden sm:inline-block text-xs font-semibold px-2 py-1 rounded-full bg-[var(--cf-action-soft)] text-[var(--cf-action)]">
              {t(locale, 'syntheticBadge')}
            </span>
          </div>

          <nav
            aria-label="Primary"
            className="flex flex-wrap items-center gap-2 text-sm font-semibold"
          >
            <Link
              href={`/${locale}`}
              className="min-h-[44px] px-3 inline-flex items-center rounded-xl text-[var(--cf-text)] hover:bg-[var(--cf-action-soft)]"
            >
              {t(locale, 'navDirectory')}
            </Link>
            <Link
              href={`/${locale}/visits`}
              className="min-h-[44px] px-3 inline-flex items-center rounded-xl text-[var(--cf-text)] hover:bg-[var(--cf-action-soft)]"
            >
              {t(locale, 'navVisits')}
            </Link>
            <Link
              href={`/${locale}/admin`}
              className="min-h-[44px] px-3 inline-flex items-center rounded-xl text-[var(--cf-text)] hover:bg-[var(--cf-action-soft)]"
            >
              {t(locale, 'navAdmin')}
            </Link>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label={t(locale, 'languageSwitch')}
              className="inline-flex rounded-xl border border-[var(--cf-border)] overflow-hidden"
            >
              {SUPPORTED_LOCALES.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => switchLocale(loc)}
                  aria-pressed={loc === locale}
                  className={`min-h-[44px] px-3 text-xs font-bold uppercase cursor-pointer ${
                    loc === locale
                      ? 'bg-[var(--cf-action)] text-white'
                      : 'bg-[var(--cf-surface)] text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)]'
                  }`}
                >
                  {loc}
                </button>
              ))}
            </div>

            {session ? (
              <div className="flex items-center gap-2">
                <span className="hidden md:inline text-xs text-[var(--cf-muted)]">
                  {t(locale, 'signedInAs')}{' '}
                  <strong className="text-[var(--cf-text)]">
                    <bdi>{session.user.identifier}</bdi>
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="cf-btn-secondary text-sm"
                >
                  {t(locale, 'navLogout')}
                </button>
              </div>
            ) : (
              <Link href={`/${locale}/login`} className="cf-btn-primary text-sm">
                {t(locale, 'navLogin')}
              </Link>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
