'use client';
import Link from 'next/link';
import { Activation, words } from './Tickets';

import { Waves } from './Waves';
import { Eye, EyeOff, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { t, type Locale } from '@cliniflow/contracts';
import { apiFetch, ApiClientError, type SessionInfo } from '@/lib/api';
import { useAuth } from './AuthProvider';

export function LoginClient({
  locale,
  signup = false,
}: {
  locale: Locale;
  signup?: boolean;
}) {
  const l = words(locale),
    create = l(
      'Créer un compte patient',
      'إنشاء حساب مريض',
      'Create patient account',
    ),
    [name, setName] = useState(''),
    [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get('next');
  const { setSession } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (signup) {
        if (confirm !== password) {
          setError(
            l(
              'Mots de passe différents',
              'كلمتا المرور غير متطابقتين',
              'Passwords do not match',
            ),
          );
          return;
        }
        await apiFetch('/signup', {
          method: 'POST',
          body: JSON.stringify({
            identifier: identifier.trim(),
            name,
            password,
            locale,
          }),
        });
      }
      const data = await apiFetch<SessionInfo>('/sessions', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      setSession(data);
      const safeNext =
        nextUrl &&
        nextUrl.startsWith('/' + locale + '/') &&
        !nextUrl.includes(String.fromCharCode(92))
          ? nextUrl
          : '/' +
            locale +
            (data.isOperator || data.memberships.length ? '/admin' : '/visits');
      router.push(safeNext);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setError(t(locale, 'loginFailed'));
      } else {
        setError(
          err instanceof ApiClientError && err.status === 409
            ? l('Identifiant déjà pris', 'اسم المستخدم محجوز', 'Username taken')
            : err instanceof ApiClientError && err.status < 500
              ? l('Vérifiez les champs', 'تحقق من الحقول', 'Check your details')
              : t(locale, 'errorNetwork'),
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-frame cf-card">
      <aside className="welcome">
        <Waves />
        <div>
          <h2>
            {
              {
                ar: 'كل مواعيدك في مكان واحد',
                fr: 'Vos rendez-vous au même endroit',
                en: 'Your visits in one place',
              }[locale]
            }
          </h2>
          <p>{t(locale, 'visitsSubtitle')}</p>
        </div>
      </aside>
      <div className="login-form space-y-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">
            {signup ? create : t(locale, 'loginTitle')}
          </h1>
          <p className="text-sm">
            {signup
              ? l(
                  'Pour les patients uniquement',
                  'التسجيل مخصص للمرضى فقط',
                  'For patients only',
                )
              : l(
                  'Patients et personnel utilisent le même formulaire.',
                  'للمريض والمدير والطاقم. نفتح لك الصفحة المناسبة لحسابك.',
                  'Patients and staff sign in here. Your account determines your dashboard.',
                )}
          </p>
        </div>
        <Link
          className="cf-btn-secondary w-full"
          href={
            '/' +
            locale +
            (signup ? '/login' : '/signup') +
            (nextUrl ? '?next=' + encodeURIComponent(nextUrl) : '')
          }
        >
          {signup ? t(locale, 'navLogin') : create}
        </Link>
        {!signup && process.env.NODE_ENV === 'development' && (
          <div className="text-sm space-y-1">
            <p>
              {l(
                'Démo locale · mot de passe dans .env',
                'تجربة محلية · كلمة المرور في ملف ‎.env',
                'Local demo · password in .env',
              )}
            </p>
            <div className="flex gap-2">
              {(
                [
                  ['patientOne', l('Patient', 'مريض', 'Patient')],
                  ['adminA', l('Admin', 'مدير', 'Admin')],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="cf-btn-secondary"
                  onClick={() => {
                    setIdentifier(id);
                    setPassword('');
                  }}
                >
                  {label} · {id}
                </button>
              ))}
            </div>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-[var(--cf-danger-soft)] text-[var(--cf-danger)] text-sm font-semibold"
          >
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          {signup && (
            <label className="block">
              {l('Nom complet', 'الاسم الكامل', 'Full name')}
              <input
                className="cf-input"
                autoComplete="name"
                id="signup-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                maxLength={100}
              />
            </label>
          )}
          <div>
            <label
              htmlFor="login-identifier"
              className="block text-sm font-semibold mb-1"
            >
              {l('Identifiant', 'اسم المستخدم', 'Username')}{' '}
              {signup && <bdi dir="ltr">3–60 · A–Z a–z 0–9 . _ -</bdi>}
            </label>
            <input
              id="login-identifier"
              type="text"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="cf-input"
              dir="ltr"
              pattern={signup ? String.raw`[a-zA-Z0-9._\-]{3,60}` : undefined}
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-semibold mb-1"
            >
              {t(locale, 'loginPassword')} {signup && '(12–128)'}
            </label>
            <div className="password">
              <input
                id="login-password"
                type={visible ? 'text' : 'password'}
                autoComplete={signup ? 'new-password' : 'current-password'}
                minLength={signup ? 12 : undefined}
                maxLength={128}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="cf-input"
              />
              <button
                type="button"
                aria-label={
                  {
                    ar: 'إظهار كلمة المرور',
                    fr: 'Afficher le mot de passe',
                    en: 'Show password',
                  }[locale]
                }
                aria-pressed={visible}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {signup && (
            <label className="block">
              {l(
                'Confirmer le mot de passe',
                'تأكيد كلمة المرور',
                'Confirm password',
              )}
              <input
                className="cf-input"
                id="signup-confirm"
                required
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="cf-btn-primary w-full"
          >
            {submitting
              ? t(locale, 'loginSubmitting')
              : signup
                ? create
                : t(locale, 'loginSubmit')}
            <ArrowRight size={18} className="forward" aria-hidden />
          </button>
        </form>
        {!signup && <Activation locale={locale} />}
      </div>
    </div>
  );
}
