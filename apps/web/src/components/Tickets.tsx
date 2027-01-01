'use client';
import { useState, useRef, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { QrCode, Printer } from 'lucide-react';
import { type Locale } from '@cliniflow/contracts';
import { apiFetch, formatLocalDate, formatLocalTime } from '@/lib/api';
import { useAuth } from './AuthProvider';
export const words = (locale: Locale) => (fr: string, ar: string, en: string) =>
  ({ fr, ar, en })[locale];
type Pass = {
  token: string;
  number: string;
  start: string;
  zone: string;
  clinic: string;
  doctor: string;
  room: string;
};
export function Ticket({
  appointmentId,
  clinicId,
  locale,
  inline = false,
}: {
  appointmentId: string;
  clinicId?: string;
  locale: Locale;
  inline?: boolean;
}) {
  const { session } = useAuth(),
    l = words(locale);
  const dialog = useRef<HTMLDialogElement>(null);
  const [pass, set] = useState<Pass>(),
    [error, fail] = useState(false),
    [busy, wait] = useState(false);
  async function issue() {
    wait(true);
    fail(false);
    try {
      set(
        await apiFetch<Pass>('/tickets', {
          method: 'POST',
          csrfToken: session?.csrfToken,
          body: JSON.stringify({ appointmentId, clinicId }),
        }),
      );
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      {inline&&<div className="emerald-qr-preview">{pass?<QRCodeSVG value={pass.token} size={116} marginSize={2}/>:<QrCode size={48} aria-hidden/>}<span>{l("Billet QR","تذكرة QR","QR ticket")}</span>{!pass&&<><button className="cf-btn cf-btn-primary cf-btn-sm" type="button" disabled={busy} onClick={()=>void issue()}>{l("Générer","إصدار الرمز","Generate")}</button><small>{l("Remplace le QR précédent, le cas échéant.","يستبدل الرمز السابق إن وجد.","Replaces any previous QR.")}</small></>}{error&&<p role="alert">{l("Billet indisponible","التذكرة غير متاحة","Ticket unavailable")}</p>}</div>}
      {(!inline||pass)&&<button
        className="cf-btn cf-btn-secondary cf-btn-sm"
        type="button"
        onClick={() => dialog.current?.showModal()}
      >
        <QrCode size={17} />
        {inline?l('Imprimer','طباعة','Print'):l('Billet QR','تذكرة QR','QR ticket')}
      </button>}
      <dialog
        className="pass"
        ref={dialog}
        onClose={() => {
          if(!inline)set(undefined);
          fail(false);
        }}
      >
        {pass ? (
          <section>
            <strong>CliniFlow · {pass.clinic}</strong>
            <h2 dir="ltr">{pass.number}</h2>
            <QRCodeSVG value={pass.token} size={204} marginSize={4} />
            <p>{pass.doctor}</p>
            <p>
              {formatLocalDate(pass.start, locale, pass.zone)} ·{' '}
              {formatLocalTime(pass.start, pass.zone)}
            </p>
            <p>
              {l('Salle', 'القاعة', 'Room')} {pass.room}
            </p>
            {inline&&<button type="button" className="cf-btn-secondary" disabled={busy} onClick={()=>{if(window.confirm(l("Un nouveau QR invalide le précédent.","إصدار رمز جديد يلغي الرمز السابق.","A new QR replaces the previous one.")))void issue()}}>{l("Nouveau QR","رمز جديد","New QR")}</button>}
            <button className="cf-btn-primary" onClick={() => window.print()}>
              <Printer size={16} />
              {l('Imprimer', 'طباعة', 'Print')}
            </button>
          </section>
        ) : (
          <>
            <p>
              {l(
                'Un nouveau QR invalide le précédent.',
                'إصدار رمز جديد يلغي الرمز السابق.',
                'A new QR replaces the previous one.',
              )}
            </p>
            <button disabled={busy} className="cf-btn-primary" onClick={issue}>
              {l('Générer', 'إصدار الرمز', 'Generate')}
            </button>
          </>
        )}
        {error && (
          <p role="alert">
            {l(
              'Billet indisponible',
              'التذكرة غير متاحة',
              'Ticket unavailable',
            )}
          </p>
        )}
        <button
          className="cf-btn-secondary"
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          {l('Fermer', 'إغلاق', 'Close')}
        </button>
      </dialog>
    </div>
  );
}
export function Activation({ locale }: { locale: Locale }) {
  const l = words(locale),
    [note, set] = useState(''),
    [busy, wait] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    wait(true);
    try {
      await apiFetch('/activations', {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(new FormData(f))),
      });
      f.reset();
      set(
        l(
          'Compte actif. Connectez-vous ci-dessus.',
          'تم التفعيل. سجّل الدخول أعلاه.',
          'Activated. Sign in above.',
        ),
      );
    } catch {
      set(
        l(
          'Vérifiez le code et l’identifiant.',
          'تحقق من الرمز ومعرّف الدخول.',
          'Check your code and username.',
        ),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <details className="ops">
      <summary>
        {l('Activer une invitation', 'تفعيل دعوة', 'Activate invitation')}
      </summary>
      <form onSubmit={submit}>
        <label>
          {l('Code', 'رمز الدعوة', 'Code')}
          <input name="code" dir="ltr" required autoComplete="off" />
        </label>
        <label>
          {l('Identifiant', 'معرّف الدخول', 'Username')} (a–z, A–Z, 0–9, . _ -)
          <input
            name="identifier"
            dir="ltr"
            required
            pattern="[a-zA-Z0-9._\\-]{3,60}"
            autoComplete="username"
          />
        </label>
        <label>
          {l('Mot de passe', 'كلمة المرور', 'Password')} (12+)
          <input
            type="password"
            name="password"
            minLength={12}
            maxLength={128}
            required
            autoComplete="new-password"
          />
        </label>
        <button disabled={busy} className="cf-btn-primary">
          {l('Activer', 'تفعيل', 'Activate')}
        </button>
        <p role="status">{note}</p>
      </form>
    </details>
  );
}
export async function readQr(file: File) {
  if (file.size > 12000000) throw Error();
  const img = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas'),
      scale = Math.min(1, 1800 / Math.max(img.width, img.height));
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = (await import('jsqr')).default(
      pixels.data,
      pixels.width,
      pixels.height,
    )?.data;
    if (!code || !/^[a-zA-Z0-9_-]{43}$/.test(code)) throw Error();
    return code;
  } finally {
    img.close();
  }
}
