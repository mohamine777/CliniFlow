import { Suspense } from 'react';
import { isSupportedLocale, t } from '@cliniflow/contracts';
import { notFound } from 'next/navigation';
import { LoginClient } from '@/components/LoginClient';

export default async function SignupPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isSupportedLocale(lang)) notFound();

  return (
    <Suspense
      fallback={
        <div className="cf-card p-8 text-center text-[var(--cf-muted)]">
          {t(lang, 'loading')}
        </div>
      }
    >
      <LoginClient signup locale={lang} />
    </Suspense>
  );
}
