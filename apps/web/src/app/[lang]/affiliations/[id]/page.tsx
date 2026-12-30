import { Suspense } from 'react';
import { isSupportedLocale, t } from '@cliniflow/contracts';
import { notFound } from 'next/navigation';
import { BookingClient } from '@/components/BookingClient';

export default async function AffiliationPage({
  params,
}: {
  params: Promise<{ lang: string; id: string }>;
}) {
  const { lang, id } = await params;
  if (!isSupportedLocale(lang)) notFound();

  return (
    <Suspense
      fallback={
        <div className="cf-card p-8 text-center text-[var(--cf-muted)]">
          {t(lang, 'loading')}
        </div>
      }
    >
      <BookingClient locale={lang} affiliationId={id} />
    </Suspense>
  );
}
