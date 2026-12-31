'use client';

import {
  CalendarDays,
  Globe2,
  Hospital,
  LogOut,
  Search,
  UserRound,
} from 'lucide-react';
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
      <header
        className={
          pathname.includes('/affiliations/') || pathname.endsWith('/admin')
            ? 'mast workspace'
            : 'mast'
        }
      >
        <div className="mast-inner">
          <Link className="wordmark" href={`/${locale}`} dir="ltr">
            <svg
              aria-hidden="true"
              width="36"
              height="36"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 40 40"
            >
              <rect width="40" height="40" rx="13" fill="#1956de" />
              <path
                d="M6 21h7l5-13 6 24 4-11h6"
                stroke="white"
                strokeWidth="3.3"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>
              Clini<strong>Flow</strong>
            </span>
            <span className="demo-badge">
              {{ ar: 'تجريبي', fr: 'Démo', en: 'Demo' }[locale]}
            </span>
          </Link>
          <nav
            aria-label={
              {
                ar: 'القائمة الرئيسية',
                fr: 'Navigation principale',
                en: 'Main navigation',
              }[locale]
            }
          >
            {(
              [
                ['', 'navDirectory', Search],
                ['/visits', 'navVisits', CalendarDays],
                ['/admin', 'navAdmin', Hospital],
              ] as const
            ).map(([slug, key, Icon]) => {
              const href = `/${locale}${slug}`;
              const active =
                pathname === href ||
                (!slug && pathname.startsWith(href + '/affiliations/'));
              return (
                <Link
                  key={key}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={17} aria-hidden />
                  {t(locale, key)}
                </Link>
              );
            })}
          </nav>
          <div className="tools">
            <label className="locale">
              <Globe2 size={17} aria-hidden />
              <select
                value={locale}
                aria-label={t(locale, 'languageSwitch')}
                onChange={(e) => switchLocale(e.target.value as Locale)}
              >
                {SUPPORTED_LOCALES.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            {session ? (
              <button
                type="button"
                className="cf-btn-secondary"
                title={session.user.identifier}
                onClick={() => void logout()}
              >
                <LogOut size={16} aria-hidden />
                <span>{t(locale, 'navLogout')}</span>
                <span className="sr-only">{session.user.identifier}</span>
              </button>
            ) : (
              <>
                <Link
                  className="text-sm font-semibold text-blue-700"
                  href={'/' + locale + '/signup'}
                >
                  {
                    { ar: 'تسجيل جديد', fr: 'Inscription', en: 'Sign up' }[
                      locale
                    ]
                  }
                </Link>
                <Link className="cf-btn-primary" href={`/${locale}/login`}>
                  <UserRound size={16} aria-hidden />
                  {t(locale, 'navLogin')}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
