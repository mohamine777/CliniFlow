import { isSupportedLocale } from '@cliniflow/contracts';
import { notFound } from 'next/navigation';
import { VisitsClient } from '@/components/VisitsClient';

export default async function VisitsPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isSupportedLocale(lang)) notFound();
  return <VisitsClient locale={lang} />;
}
