'use client';

import { messages } from './ContactCode';
import { useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  MapPin,
  UserPlus,
} from 'lucide-react';
import { normalizeContact, type Locale } from '@cliniflow/contracts';
import { apiFetch, ApiClientError, type SessionInfo } from '@/lib/api';
import { useAuth } from './AuthProvider';
import { Activation } from './Tickets';
import {
  Button,
  Input,
  Logo,
  MedicalIllustration,
  WilayaSelector,
  useToast,
} from './ui';

export function RegisterClient({ locale }: { locale: Locale }) {
  const { setSession } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState<'patient' | 'clinic'>('patient');
  const [displayName, setDisplayName] = useState('');
  const m = messages(locale);
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [codes, setCodes] = useState(false);
  const [code, setCode] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const l = (ar:string,fr:string,en:string) => ({ar,fr,en})[locale];
  const phoneLabel = l('رقم الهاتف','Numéro de téléphone','Mobile number');
  const emailLabel = l('البريد الإلكتروني','Adresse e-mail','Email address');
  const [confirmation, confirm] = useState('');
  const [password, setPassword] = useState('');
  const [wilaya, setWilaya] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = {
    ar: {
      title: 'إنشاء حساب جديد',
      sub: 'سجّل كمريض لحجز المواعيد أو فعّل دعوة عيادتك.',
      asideTitle: 'ابدأ رحلتك مع كليني فلو',
      asideBody:
        'حساب واحد للمرضى يتيح حجز المواعيد، حفظ تذاكر QR، ومتابعة الدور عبر العيادات المنشورة.',
      p1: 'تسجيل مجاني وسريع للمرضى',
      p2: 'اختيار ولايتك من بين 69 ولاية جزائرية',
      p3: 'العيادات الجديدة تُعتمد عبر إدارة المنصة',
      tabPatient: 'حساب مريض',
      tabClinic: 'عيادة أو طاقم طبي',
      nameLabel: 'الاسم الكامل',
      namePlaceholder: 'مثال: أمين بن علي',
      pwLabel: 'كلمة المرور',
      pwHint: '8 أحرف على الأقل',
      wilayaLabel: 'الولاية المفضلة (اختياري)',
      submit: 'إنشاء الحساب والمتابعة',
      genericErr: 'تعذر إنشاء الحساب. تحقق من الحقول المدخلة.',
      created: 'تم إنشاء حسابك بنجاح!',
      haveAccount: 'لديك حساب بالفعل؟',
      signIn: 'تسجيل الدخول',
      clinicInfo:
        'في هذه النسخة المحلية، يتم إنشاء مساحات العيادات الجديدة واعتمادها بواسطة مشغل المنصة (Operator). إذا كنت طبيبًا أو موظف استقبال ولديك رمز دعوة صالح 24 ساعة، فعّله أدناه.',
    },
    fr: {
      title: 'Créer un compte',
      sub: 'Inscrivez-vous en tant que patient ou activez une invitation clinique.',
      asideTitle: 'Démarrez avec CliniFlow',
      asideBody:
        'Un compte patient unique pour réserver, garder vos billets QR et suivre votre tour.',
      p1: 'Inscription patient simple et rapide',
      p2: 'Sélection parmi les 69 wilayas d’Algérie',
      p3: 'Approbation des cliniques par l’opérateur',
      tabPatient: 'Patient',
      tabClinic: 'Clinique / Équipe',
      nameLabel: 'Nom complet',
      namePlaceholder: 'Ex. Amine Benali',
      pwLabel: 'Mot de passe',
      pwHint: '8 caractères minimum',
      wilayaLabel: 'Wilaya préférée (optionnel)',
      submit: 'Créer mon compte',
      genericErr: 'Impossible de créer le compte. Vérifiez vos champs.',
      created: 'Compte créé avec succès !',
      haveAccount: 'Vous avez déjà un compte ?',
      signIn: 'Se connecter',
      clinicInfo:
        'Dans cette version locale, les nouvelles cliniques sont créées et approuvées par l’opérateur de la plateforme. Si vous avez reçu un code d’invitation (24 h), activez-le ci-dessous.',
    },
    en: {
      title: 'Create an account',
      sub: 'Register as a patient to book visits or activate a clinic staff invitation.',
      asideTitle: 'Get started with CliniFlow',
      asideBody:
        'One patient account lets you book visits, access QR tickets, and follow your live queue position.',
      p1: 'Fast patient self-registration',
      p2: 'All 69 Algerian wilayas supported',
      p3: 'New clinics are approved via platform review',
      tabPatient: 'Patient',
      tabClinic: 'Clinic / Staff',
      nameLabel: 'Full name',
      namePlaceholder: 'e.g. Amine Benali',
      pwLabel: 'Password',
      pwHint: 'At least 8 characters',
      wilayaLabel: 'Preferred wilaya (optional)',
      submit: 'Create account & continue',
      genericErr: 'Could not create account. Please verify your inputs.',
      created: 'Account created successfully!',
      haveAccount: 'Already have an account?',
      signIn: 'Sign in',
      clinicInfo:
        'In this local environment, new clinic workspaces are provisioned and approved by the platform operator. If you received a 24-hour staff or patient invitation code, activate it below.',
    },
  }[locale];

  async function onSubmit(resend = false) {
    if (submitting) return;
    const contact = normalizeContact(email);
    const phone = normalizeContact(mobile);
    if (!contact?.includes('@') || !phone?.startsWith('+213') || displayName.trim().length < 2) {
      setError(l('تحقق من الاسم والبريد ورقم الهاتف.', 'Vérifiez votre nom, votre e-mail et votre mobile.', 'Check your name, email and mobile number.'));
      return;
    }
    if (password !== confirmation) {
      setError(m.mismatch);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (!codes || resend) {
        await apiFetch('/sessions/otp', {method:'POST',body:JSON.stringify({contact, purpose:'register',locale})});
        setCode(''); setCodes(true);
        return;
      }
      const data = await apiFetch<SessionInfo>('/sessions/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName,
          contact,
          code, phone,
          password,
          preferredLocale: locale,
          ...(wilaya ? { preferredWilaya: wilaya } : {}),
        }),
      });
      setSession(data);
      notify(copy.created, 'success');
    } catch (err) {
      if (!codes || resend) {
        setError(err instanceof ApiClientError && err.status === 429 ? m.wait : m.unavailable);
      } else if (err instanceof ApiClientError && err.status === 409) {
        setError(l('تعذّر إنشاء الحساب. تحقق من بياناتك أو سجّل الدخول.', 'Création impossible. Vérifiez vos informations ou connectez-vous.', 'Could not create the account. Check your details or sign in.'));
      } else if (err instanceof ApiClientError && err.status === 422) {
        setError(m.wrong);
      } else {
        setError(copy.genericErr);
      }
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
                <Building2 size={16} aria-hidden />
                <span>{copy.p3}</span>
              </li>
            </ul>
          </div>
        </div>
        <MedicalIllustration variant="auth" />
      </aside>

      <div className="cf-auth-main">
        <div className="emerald-auth-card-title">
          <span className="emerald-auth-icon"><UserPlus size={20} aria-hidden/></span><h2>{copy.title}</h2>
          <p className="cf-auth-sub emerald-login-note">{copy.sub}</p>
        </div>

        <div className="cf-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'patient'}
            className={`cf-tab${tab === 'patient' ? ' is-active' : ''}`}
            onClick={() => setTab('patient')}
          >
            <UserPlus
              size={14}
              aria-hidden
              style={{ display: 'inline', marginInlineEnd: 6 }}
            />
            {copy.tabPatient}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'clinic'}
            className={`cf-tab${tab === 'clinic' ? ' is-active' : ''}`}
            onClick={() => setTab('clinic')}
          >
            <Building2
              size={14}
              aria-hidden
              style={{ display: 'inline', marginInlineEnd: 6 }}
            />
            {copy.tabClinic}
          </button>
        </div>

        {tab === 'patient' ? (
          <>
            {error && (
              <div role="alert" className="cf-alert cf-alert-error">
                {error}
              </div>
            )}

            <form style={{display:'grid',gap:15}} onSubmit={event=>{event.preventDefault(); void onSubmit();}}>
            {!codes ? <>
              <Input
                id="reg-name"
                maxLength={120}
                label={copy.nameLabel}
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={copy.namePlaceholder}
              />

              <Input id="reg-phone" type="tel" label={phoneLabel} autoComplete="tel" dir="ltr"
                placeholder="06 12 34 56 78" maxLength={30} required value={mobile} onChange={e=>setMobile(e.target.value)} />
              <Input id="reg-email" type="email" label={emailLabel} autoComplete="email" dir="ltr"
                placeholder="name@gmail.com" maxLength={160} required value={email} onChange={e=>setEmail(e.target.value)} />
              <div className="cf-field">
                <label htmlFor="reg-wilaya" className="cf-label">
                  <MapPin size={15} aria-hidden />
                  <span>{copy.wilayaLabel}</span>
                </label>
                <WilayaSelector
                  id="reg-wilaya"
                  locale={locale}
                  value={wilaya}
                  allowAll={false}
                  onChange={setWilaya}
                />
              </div>

              <Input
                id="reg-pw"
                autoComplete="new-password"
                label={copy.pwLabel}
                hint={copy.pwHint}
                type={showPw ? 'text' : 'password'}
                dir="ltr"
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                endAdornment={
                  <button
                    type="button"
                    className="cf-icon-btn"
                    style={{ border: 0, background: 'transparent' }}
                    aria-label={m.toggle}
                    onClick={() => setShowPw(!showPw)}
                  >
                    {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                }
              />

              <Input
                id="reg-confirm"
                label={m.confirm}
                type={showConfirm ? 'text' : 'password'}
                endAdornment={<button type="button" className="cf-icon-btn" style={{border:0, background:'transparent'}} aria-label={m.toggle+' — '+m.confirm} onClick={()=>setShowConfirm(!showConfirm)}>
                 {showConfirm ? <EyeOff size={17}/> : <Eye size={17}/>}</button>}
                autoComplete="new-password"
                dir="ltr"
                required
                maxLength={128}
                value={confirmation}
                onChange={(e) => confirm(e.target.value)}
              />
            </> : <>
              <div role="status" className="cf-alert cf-alert-info">{m.signup}</div>
              <Input id="email-code" label={m.code} autoComplete="one-time-code"
                 hint={email} dir="ltr" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code}
                 onChange={e=>setCode(e.target.value.replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/[^0-9]/g,''))}/>
              <div className="cf-auth-links">
               <Button type="button" variant="ghost" disabled={submitting} onClick={()=>{setCodes(false);setError(null)}}>{m.edit}</Button>
               <Button type="button" variant="ghost" disabled={submitting} onClick={()=>void onSubmit(true)}>{m.retry}</Button>
              </div>
            </>}
            <Button type="submit" size="lg" fullWidth loading={submitting}>{codes?l('تأكيد الحساب','Confirmer mon compte','Verify account'):copy.submit}</Button>
            </form>
          </>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="cf-alert cf-alert-warning">
              <Info size={16} aria-hidden style={{ flex: 'none' }} />
              <span>{copy.clinicInfo}</span>
            </div>
            <Activation locale={locale} />
          </div>
        )}

        <div className="cf-auth-links">
          <span>
            {copy.haveAccount}{' '}
            <Link href={`/${locale}/login`}>{copy.signIn}</Link>
          </span>
        </div>
      </div>
    </div>
  );
}
