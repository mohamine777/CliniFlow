'use client';

import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { t, type Locale } from '@cliniflow/contracts';
import { useAuth } from './AuthProvider';
import { safeLoginNext } from '@/lib/safe-next';

type Props = { locale: Locale; children: ReactNode };

export function AccountLinks({ locale, children }: Props) {
  const { session } = useAuth();
  if (!session) return children;
  const staff = session.memberships.length > 0;
  return <li>
    <Link href={`/${locale}/${staff ? 'admin' : 'visits'}`}>
      {t(locale, staff ? 'navAdmin' : 'navVisits')}
    </Link>
  </li>;
}

export function GuestPage({locale, children, login = false}: Props & { login?: boolean }) {
  const { session } = useAuth();
  const router = useRouter();
  const query = useSearchParams();
  const next = login ? query.get('next') : null;
  useEffect(() => {
    if (!session) return;
    const fallback = `/${locale}/${session.memberships.length ? 'admin' : 'visits'}`;
    router.replace(safeLoginNext(next,locale) ?? fallback);
  }, [session, locale, next, router]);
  if (session) return <div role="status" className="cf-card p-8">{t(locale,'loading')}</div>;
  return children;
}
