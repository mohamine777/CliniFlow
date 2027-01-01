import { AccountLinks } from '@/components/SessionLinks';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocaleDir, isSupportedLocale, t } from '@cliniflow/contracts';
import { AuthProvider } from '@/components/AuthProvider';
import { Logo, Navbar, ToastProvider } from '@/components/ui';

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

  const footer = {
    ar: {
      platform: 'المنصة',
      accounts: 'الحسابات',
      info: 'معلومات التشغيل',
      register: 'إنشاء حساب مريض',
      login: 'تسجيل الدخول',
      recovery: 'استعادة كلمة المرور',
      tv: 'شاشة الانتظار TV',
      coverage: 'تغطية جميع ولايات الجزائر (69 ولاية: 58 معتمدة + 11 مستحدثة)',
      demo: 'بيئة محلية ببيانات اصطناعية فقط. لا تُستخدم لبيانات مرضى حقيقية.',
      rights: 'كليني فلو · نموذج عرض طبي',
    },
    fr: {
      platform: 'Plateforme',
      accounts: 'Comptes',
      info: 'Informations',
      register: 'Inscription patient',
      login: 'Connexion',
      recovery: 'Mot de passe oublié',
      tv: 'Écran d’attente TV',
      coverage: 'Couverture de 69 wilayas d’Algérie (58 opérationnelles + 11 nouvelles)',
      demo: 'Environnement local synthétique uniquement. Aucune donnée patient réelle.',
      rights: 'CliniFlow · Démonstration médicale',
    },
    en: {
      platform: 'Platform',
      accounts: 'Accounts',
      info: 'Operations',
      register: 'Patient sign up',
      login: 'Sign in',
      recovery: 'Password recovery',
      tv: 'Waiting room TV',
      coverage: '69 Algerian wilayas covered (58 operational + 11 newly decreed)',
      demo: 'Local synthetic demo environment only. No real patient data.',
      rights: 'CliniFlow · Healthcare demo',
    },
  }[lang];

  return (
    <html lang={lang} dir={dir}>

      <body>
        <AuthProvider>
          <ToastProvider>
            <div className="cf-shell">
              <Suspense
                fallback={
                  <div
                    style={{
                      height: 70,
                      background: '#fff',
                      borderBottom: '1px solid #e2e8f0',
                    }}
                  />
                }
              >
                <Navbar locale={lang} />
              </Suspense>
              <main id="main-content" className="cf-main">
                {children}
              </main>
              <footer className="cf-footer">
                <div className="cf-footer-inner">
                  <div>
                    <Logo href={`/${lang}`} />
                    <p
                      style={{
                        marginTop: 10,
                        fontSize: 13.5,
                        color: 'var(--cf-muted)',
                        maxWidth: 300,
                      }}
                    >
                      {t(lang, 'tagline')}
                    </p>
                  </div>
                  <div>
                    <h4>{footer.platform}</h4>
                    <ul className="cf-footer-list">
                      <li>
                        <Link href={`/${lang}`}>{t(lang, 'navDirectory')}</Link>
                      </li>
                      <li>
                        <Link href={`/${lang}/visits`}>{t(lang, 'navVisits')}</Link>
                      </li>
                      <li>
                        <Link href={`/${lang}/admin`}>{t(lang, 'navAdmin')}</Link>
                      </li>
                      <li>
                        <Link href={`/tv/${lang}`}>{footer.tv}</Link>
                      </li>
                    </ul>
                  </div>
                  <div>
                    <h4>{footer.accounts}</h4>
                    <ul className="cf-footer-list">
                      <AccountLinks locale={lang}>
                      <li>
                        <Link href={`/${lang}/register`}>{footer.register}</Link>
                      </li>
                      <li>
                        <Link href={`/${lang}/login`}>{footer.login}</Link>
                      </li>
                      <li>
                        <Link href={`/${lang}/forgot-password`}>
                          {footer.recovery}
                        </Link>
                      </li>
                      </AccountLinks>
                    </ul>
                  </div>
                  <div>
                    <h4>{footer.info}</h4>
                    <ul className="cf-footer-list">
                      <li>{footer.coverage}</li>
                      <li>{t(lang, 'timeZoneNote')}</li>
                    </ul>
                  </div>
                </div>
                <div className="cf-footer-bottom">
                  <span>{footer.rights}</span>
                  <span>{footer.demo}</span>
                </div>
              </footer>
            </div>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
