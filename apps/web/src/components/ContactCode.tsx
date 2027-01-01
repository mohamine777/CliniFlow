'use client';
import { type ReactNode, useState, useEffect, useRef } from 'react';
import { normalizeContact, type Locale } from '@cliniflow/contracts';
import { apiFetch, ApiClientError } from '@/lib/api';
import { Input, Button } from './ui';

export function messages(locale: Locale) {
  const l = (ar: string, fr: string, en: string) => ({ ar, fr, en })[locale];
  return {
    contact: l(
      'البريد الإلكتروني أو رقم الهاتف',
      'E-mail ou numéro de téléphone',
      'Email or phone number',
    ),
    email: l('البريد الإلكتروني','Adresse e-mail','Email address'),
    hint: l('أدخل البريد المسجّل في حسابك.', 'Saisissez l’adresse de votre compte.', 'Enter your account email.'),
    invalid: l('تحقق من البريد الإلكتروني.', 'Vérifiez votre adresse e-mail.', 'Check your email address.'),
    send: l('إرسال رمز التحقق','Envoyer le code','Send code'),
    sent: l('إذا كان البريد مرتبطًا بحساب موثّق، سيصلك رمز صالح لخمس دقائق.', 'Si cette adresse est vérifiée, vous recevrez un code valable 5 minutes.', 'If this address is verified, you’ll receive a code valid for 5 minutes.'),
    signup: l('أدخل رمز البريد خلال خمس دقائق. يمكنك إعادة الإرسال بعد دقيقة. إذا كان لديك حساب، سجّل الدخول.', 'Saisissez le code reçu par e-mail sous 5 minutes. Renvoi possible après une minute. Déjà inscrit ? Connectez-vous.', 'Enter your email code within 5 minutes. Resend after one minute. Already registered? Sign in.'),
    code: l('رمز التحقق من 6 أرقام', 'Code à 6 chiffres', '6-digit code'),
    retry: l('إعادة الإرسال', 'Renvoyer le code', 'Resend code'),
    edit: l('تعديل', 'Modifier', 'Change'),
    mismatch: l(
      'كلمتا المرور غير متطابقتين.',
      'Les mots de passe ne correspondent pas.',
      'Passwords do not match.',
    ),
    confirm: l(
      'تأكيد كلمة المرور',
      'Confirmer le mot de passe',
      'Confirm password',
    ),
    wrong: l(
      'تحقق من الرمز والبيانات أو اطلب رمزًا جديدًا.',
      'Vérifiez le code et les champs ou demandez un nouveau code.',
      'Check the code and details or request a new code.',
    ),
    wait: l(
      'انتظر قبل طلب رمز آخر.',
      'Veuillez patienter avant de demander un autre code.',
      'Please wait before requesting another code.',
    ),
    unavailable: l(
      'تعذّر إرسال الرمز. حاول لاحقًا.',
      'Envoi impossible. Réessayez plus tard.',
      'Unable to send a code. Try again later.',
    ),
    toggle: l(
      'إظهار أو إخفاء كلمة المرور',
      'Afficher ou masquer le mot de passe',
      'Show or hide password',
    ),
  };
}

export function ContactCode({
  locale,
  purpose,
  finish,
  busy,
  clear,
  children,
  submit,
}: {
  locale: Locale;
  purpose: 'register' | 'reset';
  finish: (contact: string, code: string) => void;
  busy: boolean;
  clear: () => void;
  children: ReactNode;
  submit: string;
}) {
  const m = messages(locale);
  const [value, setValue] = useState(''),
    [code, setCode] = useState(''),
    [sent, setSent] = useState(false),
    [sending, setSending] = useState(false),
    [error, setError] = useState(''),
    [seconds, count] = useState(0);
  const focus = useRef<HTMLDivElement>(null);
  const contact = normalizeContact(value);
  useEffect(() => {
    if (seconds > 0) {
      const timer = setTimeout(() => count(seconds - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [seconds]);
  async function send() {
    if (busy || sending || seconds) return;
    clear();
    if (!contact?.includes('@')) {
      setError(m.invalid);
      return;
    }
    setSending(true);
    setError('');
    try {
      await apiFetch('/sessions/otp', {
        method: 'POST',
        body: JSON.stringify({ contact, purpose, locale }),
      });
      setSent(true);
      setCode('');
      count(60);
      requestAnimationFrame(() =>
        focus.current?.querySelector('input')?.focus(),
      );
    } catch (e) {
      setError(
        e instanceof ApiClientError && e.status === 429
          ? m.wait
          : m.unavailable,
      );
    } finally {
      setSending(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!sent) void send();
        else if (contact && !busy && !sending) finish(contact, code);
      }}
      style={{ display: 'grid', gap: 15 }}
    >
      <Input
        id="contact"
        label={m.email}
        hint={sent ? undefined : m.hint}
        dir="ltr"
        required
        type="email"
        maxLength={160}
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        readOnly={sent || sending || busy}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError('');
        }}
      />
      {error && (
        <p role="alert" className="cf-alert cf-alert-error">
          {error}
        </p>
      )}
      {!sent ? (
        <Button type="submit" size="lg" fullWidth loading={sending}>
          {m.send}
        </Button>
      ) : (
        <>
          <div role="status" className="cf-alert cf-alert-info">
            {purpose === 'register' ? m.signup : m.sent}
          </div>
          <div ref={focus}>
            <Input
              id="contact-otp"
              label={m.code}
              inputMode="numeric"
              autoComplete="one-time-code"
              dir="ltr"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) =>
                setCode(
                  e.target.value
                    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
                    .replace(/[^0-9]/g, ''),
                )
              }
            />
          </div>
          <div className="cf-auth-links">
            <Button
              variant="ghost"
              disabled={busy || sending}
              onClick={() => {
                setSent(false);
                setCode('');
                setError('');
                count(0);
                clear();
              }}
            >
              {m.edit}
            </Button>
            <Button
              variant="ghost"
              disabled={busy || seconds > 0}
              loading={sending}
              onClick={() => void send()}
            >
              {m.retry}
              {seconds ? ' (' + seconds + ')' : ''}
            </Button>
          </div>
          {children}
          <Button
            size="lg"
            fullWidth
            type="submit"
            loading={busy}
            disabled={sending}
          >
            {submit}
          </Button>
        </>
      )}
    </form>
  );
}
