'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, KeyRound } from 'lucide-react';
import type { Locale } from '@cliniflow/contracts';
import { ContactCode, messages } from './ContactCode';
import { Logo, MedicalIllustration, Input } from './ui';
import { apiFetch, ApiClientError } from '@/lib/api';
import { useAuth } from './AuthProvider';
export function Recovery({ locale }: { locale: Locale }) {
  const l = (ar: string, fr: string, en: string) => ({ ar, fr, en })[locale];
  const m = messages(locale),
    [password, setPassword] = useState(''),
    [confirmation, confirm] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [done, finish] = useState(false);
  const { refresh } = useAuth();
  async function reset(contact: string, code: string) {
    if (confirmation !== password) {
      fail(m.mismatch);
      return;
    }
    wait(true);
    fail('');
    try {
      await apiFetch('/sessions/reset-password', {
        method: 'POST',
        body: JSON.stringify({ contact, code, password }),
      });
      finish(true);
      setPassword('');
      confirm('');
      void refresh();
    } catch (e) {
      fail(
        e instanceof ApiClientError && e.status === 422
          ? m.wrong
          : l(
              'تعذّر تغيير كلمة المرور. حاول لاحقًا.',
              'Impossible de modifier le mot de passe. Réessayez plus tard.',
              'Unable to change your password. Please try later.',
            ),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="cf-auth-shell">
      <aside className="cf-auth-aside">
        <div>
          <Logo href={'/' + locale} inverted />
          <div style={{ marginTop: 28 }}>
            <h2>
              {l(
                'استعد الوصول إلى حسابك',
                'Retrouvez votre accès',
                'Regain access to your account',
              )}
            </h2>
            <p>
              {l(
                'لا تشارك رمز التحقق مع أي شخص.',
                'Ne communiquez votre code à personne.',
                'Never share your verification code.',
              )}
            </p>
          </div>
        </div>
        <MedicalIllustration variant="auth" />
      </aside>
      <div className="cf-auth-main">
        <div className="emerald-recovery-head">
          <div className="cf-page-icon">
            <KeyRound size={22} />
          </div>
          <div>
            <h2>
              {l(
                'استعادة كلمة المرور',
                'Mot de passe oublié',
                'Forgot password',
              )}
            </h2>
            {!done && (
              <p className="cf-auth-sub">
                {l(
                  'سنرسل رمزًا إلى بريدك الإلكتروني الموثّق لتغيير كلمة المرور.',
                  'Un code sera envoyé à votre adresse e-mail vérifiée pour réinitialiser votre mot de passe.',
                  'We’ll send a password reset code to your verified email address.',
                )}
              </p>
            )}
          </div>
        </div>
        {done ? (
          <p role="status" className="cf-alert cf-alert-info">
            {l(
              'تم تحديث كلمة المرور. سجّل الدخول من جديد.',
              'Mot de passe modifié. Reconnectez-vous.',
              'Password changed. Sign in again.',
            )}
          </p>
        ) : (
          <>
            {error && (
              <div className="cf-alert cf-alert-error" role="alert">
                {error}
              </div>
            )}
            <ContactCode
              locale={locale}
              purpose="reset"
              finish={reset}
              busy={busy}
              clear={() => fail('')}
              submit={l(
                'حفظ كلمة المرور',
                'Enregistrer le mot de passe',
                'Save password',
              )}
            >
              <Input
                type="password"
                id="reset-password"
                label={l(
                  'كلمة المرور الجديدة',
                  'Nouveau mot de passe',
                  'New password',
                )}
                hint={l(
                  '8 أحرف على الأقل',
                  '8 caractères minimum',
                  'At least 8 characters',
                )}
                autoComplete="new-password"
                dir="ltr"
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Input
                type="password"
                id="reset-confirm"
                label={m.confirm}
                dir="ltr"
                autoComplete="new-password"
                required
                maxLength={128}
                value={confirmation}
                onChange={(e) => confirm(e.target.value)}
              />
            </ContactCode>
          </>
        )}
        <div>
          <Link
            href={'/' + locale + '/login'}
            className="cf-btn cf-btn-secondary"
          >
            <ArrowLeft size={16} className="cf-flip-rtl" />
            {l(
              'العودة لتسجيل الدخول',
              'Retour à la connexion',
              'Back to sign in',
            )}
          </Link>
        </div>
      </div>
    </div>
  );
}
