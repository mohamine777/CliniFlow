'use client';

import { messages } from './ContactCode';
import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  ShieldCheck,
  LockKeyhole,
} from 'lucide-react';
import { t, type Locale } from '@cliniflow/contracts';
import { apiFetch, ApiClientError, type SessionInfo } from '@/lib/api';
import { useAuth } from './AuthProvider';
import { Activation } from './Tickets';
import { Button, Input, Logo, MedicalIllustration, useToast } from './ui';

export function LoginClient({ locale }: { locale: Locale }) {
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<'login' | 'activate'>('login');
  const { setSession } = useAuth();
  const { notify } = useToast();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = {
    ar: {
      asideTitle: 'بوابة صحية موحدة وآمنة',
      asideBody:
        'سجّل الدخول لحجز المواعيد، متابعة تذاكر QR، أو إدارة عيادتك المستقلة.',
      p1: 'عزل كامل بين العيادات والمستخدمين',
      p2: 'تأكيد فوري ضد الحجز المزدوج',
      p3: 'تذاكر QR وطابور انتظار مباشر',
      tabLogin: 'تسجيل الدخول',
      tabActivate: 'تفعيل دعوة',
      noAccount: 'ليس لديك حساب؟',
      createAccount: 'إنشاء حساب مريض',
      forgot: 'نسيت كلمة المرور؟',
      showPw: 'إظهار كلمة المرور',
    },
    fr: {
      asideTitle: 'Un espace santé unifié et sécurisé',
      asideBody:
        'Connectez-vous pour réserver, suivre vos billets QR ou gérer votre clinique.',
      p1: 'Isolation stricte entre cliniques',
      p2: 'Confirmation immédiate sans doublon',
      p3: 'Billets QR et file d’attente directe',
      tabLogin: 'Connexion',
      tabActivate: 'Activer un code',
      noAccount: 'Pas encore de compte ?',
      createAccount: 'Créer un compte patient',
      forgot: 'Mot de passe oublié ?',
      showPw: 'Afficher le mot de passe',
    },
    en: {
      asideTitle: 'One secure workspace for care',
      asideBody:
        'Sign in to book appointments, access QR tickets, or run your independent clinic.',
      p1: 'Strict multi-clinic database isolation',
      p2: 'Atomic double-booking protection',
      p3: 'QR check-in & live waiting queue',
      tabLogin: 'Sign in',
      tabActivate: 'Activate invite',
      noAccount: 'New to CliniFlow?',
      createAccount: 'Create patient account',
      forgot: 'Forgot password?',
      showPw: 'Show password',
    },
  }[locale];

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const data = await apiFetch<SessionInfo>('/sessions', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setSession(data);
      notify(t(locale, 'signedInAs') + ' ' + data.user.displayName, 'success');
    } catch (err) {
      const msg =
        err instanceof ApiClientError && err.status === 429
          ? { ar: 'محاولات دخول كثيرة. حاول مرة أخرى خلال 15 دقيقة.', fr: 'Trop de tentatives. Réessayez dans 15 minutes.', en: 'Too many sign-in attempts. Try again in 15 minutes.' }[locale]
          : err instanceof ApiClientError && err.status === 401
          ? t(locale, 'loginFailed')
          : t(locale, 'errorNetwork');
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="cf-auth-shell">
      <aside className="cf-auth-aside">
        <div>
          <Logo href={`/${locale}`} inverted />
          <div style={{ marginTop: 28 }}>
            <h2>{copy.asideTitle}</h2>
            <p>{copy.asideBody}</p>
            <ul className="cf-auth-points">
              <li>
                <CheckCircle2 size={16} aria-hidden />
                <span>{copy.p1}</span>
              </li>
              <li>
                <CheckCircle2 size={16} aria-hidden />
                <span>{copy.p2}</span>
              </li>
              <li>
                <ShieldCheck size={16} aria-hidden />
                <span>{copy.p3}</span>
              </li>
            </ul>
          </div>
        </div>
        <MedicalIllustration variant="auth" />
      </aside>

      <div className="cf-auth-main">
        <div className="emerald-auth-card-title">
          <span className="emerald-auth-icon"><LockKeyhole size={20} aria-hidden/></span><h2>{copy.tabLogin}</h2>
          <p className="cf-auth-sub emerald-login-note">
            {
              {
                ar: 'للمرضى والطاقم. الحسابات السابقة تعمل ببيانات الدخول المعتادة.',
                fr: 'Patients et personnel. Les comptes existants conservent leur accès habituel.',
                en: 'Patients and staff can also use their existing sign-in details.',
              }[locale]
            }
          </p>
        </div>

        <div className="cf-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`cf-tab${mode === 'login' ? ' is-active' : ''}`}
            onClick={() => setMode('login')}
          >
            {copy.tabLogin}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'activate'}
            className={`cf-tab${mode === 'activate' ? ' is-active' : ''}`}
            onClick={() => setMode('activate')}
          >
            {copy.tabActivate}
          </button>
        </div>

        {mode === 'login' ? (
          <>
            {error && (
              <div role="alert" className="cf-alert cf-alert-error">
                {error}
              </div>
            )}

            <form onSubmit={onSubmit} style={{ display: 'grid', gap: 16 }}>
              <Input
                id="login-identifier"
                label={messages(locale).contact}
                type="text"
                autoComplete="username"
                required
                dir="ltr"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoCapitalize="none"
                spellCheck={false}
              />

              <Input
                id="login-password"
                label={t(locale, 'loginPassword')}
                type={visible ? 'text' : 'password'}
                autoComplete="current-password"
                required
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                endAdornment={
                  <button
                    type="button"
                    className="cf-icon-btn"
                    style={{ border: 0, background: 'transparent' }}
                    aria-label={copy.showPw}
                    aria-pressed={visible}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                }
              />

              <Button type="submit" size="lg" fullWidth loading={submitting}>
                <span>
                  {submitting
                    ? t(locale, 'loginSubmitting')
                    : t(locale, 'loginSubmit')}
                </span>
                <ArrowRight size={17} className="cf-flip-rtl" aria-hidden />
              </Button>
            </form>

            <div className="cf-auth-links">
              <span>
                {copy.noAccount}{' '}
                <Link href={`/${locale}/register`}>{copy.createAccount}</Link>
              </span>
              <Link href={`/${locale}/forgot-password`}>{copy.forgot}</Link>
            </div>
          </>
        ) : (
          <Activation locale={locale} />
        )}
      </div>
    </div>
  );
}
