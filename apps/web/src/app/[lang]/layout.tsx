import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getLocaleDir, isSupportedLocale, t } from '@cliniflow/contracts';
import { AuthProvider } from '@/components/AuthProvider';
import { AppHeader } from '@/components/AppHeader';

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isSupportedLocale(lang)) {
    notFound();
  }
  const dir = getLocaleDir(lang);

  return (
    <html lang={lang} dir={dir}>
      <body>
        <AuthProvider>
          <div className="min-h-screen flex flex-col">
            <Suspense
              fallback={
                <div className="h-16 bg-[var(--cf-surface)] border-b border-[var(--cf-border)]" />
              }
            >
              <AppHeader locale={lang} />
            </Suspense>
            <main
              id="main-content"
              className="flex-1 max-w-6xl w-full mx-auto px-4 py-6"
            >
              {children}
            </main>
            <footer className="border-t border-[var(--cf-border)] bg-[var(--cf-surface)] py-4 px-4 text-center text-xs text-[var(--cf-muted)]">
              <span>{t(lang, 'brand')}</span> ·{' '}
              <span>{t(lang, 'timeZoneNote')}</span> ·{' '}
              <span>{t(lang, 'syntheticBadge')}</span>
            </footer>
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
