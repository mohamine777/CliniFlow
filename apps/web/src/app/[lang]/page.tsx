import { Suspense } from 'react';
import { isSupportedLocale, t } from '@cliniflow/contracts';
import { notFound } from 'next/navigation';
import { DirectoryClient } from '@/components/DirectoryClient';

export default async function DirectoryPage({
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
      <DirectoryClient locale={lang} />
    </Suspense>
  );
}
