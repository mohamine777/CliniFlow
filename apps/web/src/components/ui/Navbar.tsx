'use client';

import {
  CalendarDays,
  Globe2,
  Hospital,
  LogOut,
  Search,
  UserPlus,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SUPPORTED_LOCALES, t, type Locale } from '@cliniflow/contracts';
import { ThemeSwitch } from '../ThemeSwitch';
import { useAuth } from '../AuthProvider';
import { Logo } from './Logo';

export function Navbar({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { session, offline, logout } = useAuth();

  function switchLocale(next: Locale) {
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length > 0) segments[0] = next;
    else segments.push(next);
    const qs = searchParams.toString();
    router.push(`/${segments.join('/')}${qs ? `?${qs}` : ''}`);
  }

  const nowTime = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());

  const signupLabel = {
    ar: 'إنشاء حساب',
    fr: 'Créer un compte',
    en: 'Sign up',
  }[locale];


  const isAuthPage =
    pathname.endsWith('/login') ||
    pathname.endsWith('/register') ||
    pathname.endsWith('/forgot-password');

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 cf-btn cf-btn-primary cf-btn-sm"
      >
        {t(locale, 'skipToContent')}
      </a>
      {offline && (
        <div role="alert" className="cf-offline-banner">
          {t(locale, 'offline', { time: nowTime })}
        </div>
      )}
      <header className={`cf-navbar${isAuthPage ? ' is-minimal' : ''}`}>
        <div className="cf-navbar-inner">
          <Logo href={`/${locale}`} />

          <nav
            className="cf-navbar-links"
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
                  className={`cf-nav-link${active ? ' is-active' : ''}`}
                >
                  <Icon size={16} aria-hidden />
                  <span>{t(locale, key)}</span>
                </Link>
              );
            })}
          </nav>

          <div className="cf-navbar-actions">
            <ThemeSwitch locale={locale} />
            <label className="cf-lang-pill">
              <Globe2 size={15} aria-hidden />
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
              <><Link className="emerald-account" href={`/${locale}/${session.memberships.length ? "admin" : "visits"}`}><UserRound size={15} aria-hidden /><bdi>{session.user.displayName}</bdi></Link><button
                type="button"
                className="cf-btn cf-btn-secondary cf-btn-sm"
                title={session.user.identifier}
                onClick={() => void logout()}
              >
                <LogOut size={15} aria-hidden />
                <span className="cf-hide-xs">{t(locale, 'navLogout')}</span>
              </button></>
            ) : (
              <div className="cf-auth-btns">
                <Link
                  href={`/${locale}/login`}
                  className="cf-btn cf-btn-ghost cf-btn-sm"
                >
                  <UserRound size={15} aria-hidden />
                  <span>{t(locale, 'navLogin')}</span>
                </Link>
                <Link
                  href={`/${locale}/register`}
                  className="cf-btn cf-btn-primary cf-btn-sm"
                >
                  <UserPlus size={15} aria-hidden />
                  <span className="cf-hide-xs">{signupLabel}</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
