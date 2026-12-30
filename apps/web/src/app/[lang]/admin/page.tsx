import { isSupportedLocale } from '@cliniflow/contracts';
import { notFound } from 'next/navigation';
import { AdminClient } from '@/components/AdminClient';

export default async function AdminPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isSupportedLocale(lang)) notFound();
  return <AdminClient locale={lang} />;
}
