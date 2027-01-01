import { notFound } from 'next/navigation';
import { isSupportedLocale, getLocaleDir } from '@cliniflow/contracts';
import { Screen } from '@/components/Screen';
export default async function Page({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isSupportedLocale(lang)) notFound();
  return (
    <html lang={lang} dir={getLocaleDir(lang)}>
      <body>
        <Screen locale={lang} />
      </body>
    </html>
  );
}
