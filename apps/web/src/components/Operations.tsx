'use client';
import { useState, useEffect, type FormEvent } from 'react';
import type { Locale } from '@cliniflow/contracts';
import { Users, CalendarDays, ScanLine } from 'lucide-react';
import { apiFetch, ApiClientError, newIdempotencyKey } from '@/lib/api';
import { useAuth } from './AuthProvider';
import { words, Ticket, readQr } from './Tickets';
type Person = { id: string; name: string };
type Patient = Person & { number: string; suffix?: string };
type Match = {
  people: Patient[];
  visits: (Person & {
    patient_id: string;
    starts_at: string;
    ticket_number: string;
  })[];
};
type Shift = Person & {
  affiliation_id: string;
  room_id: string;
  starts_at: string;
  ends_at: string;
  duration_min: number;
  cap: number;
  reserved_count: number;
  code: string;
  booked: number;
  breaks: { start: string; end: string }[] | null;
};
type Data = {
  members: (Person & { role: string; email?: string; status: string; specialty?:string; fee?:number })[];
  pending: (Person & { role: string })[];
  specialties: Record<string, string>[];
  rooms: { id: string; code: string }[];
  doctors: Person[];
  shifts: Shift[];
  slots: (Person & { starts_at: string; service: string; channel: string })[];
  now: string;
};
const day = (iso: string) =>
  new Date(Date.parse(iso) + 3600000).toISOString().slice(0, 10);
const hm = (iso: string) =>
  new Date(Date.parse(iso) + 3600000).toISOString().slice(11, 16);
const stamp = (iso: string) => day(iso) + ' · ' + hm(iso);
export function Operations({
  clinic,
  roles,
  locale,
  refresh,
}: {
  clinic: string;
  roles: string[];
  locale: Locale;
  refresh: () => void;
}) {
  const { session } = useAuth(),
    l = words(locale),
    base = '/clinics/' + clinic + '/',
    admin = roles.includes('clinic_admin');
  const [data, set] = useState<Data>(),
    [tab, open] = useState(''),
    [busy, wait] = useState(false),
    [note, say] = useState(''),
    [error, fail] = useState(''),
    [code, show] = useState(''),
    [editingSec, editSec] = useState<string | null>(null),
    [deleting, selectDelete] = useState<string | null>(null),
    [doctor, toggle] = useState(false),
    [edit, change] = useState<Shift>(),
    [matches, found] = useState<Match>(),
    [person, pick] = useState<Patient>();
  const unavailable = l(
    'Actualisation impossible. Rechargez la page.',
    'تعذّر التحديث. أعد تحميل الصفحة.',
    'Refresh failed. Reload the page.',
  );
  useEffect(() => {
    let live = true;
    apiFetch<Data>(base + 'operations')
      .then((d) => {
        if (live) set(d);
      })
      .catch(() => {
        if (live) fail(unavailable);
      });
    return () => {
      live = false;
    };
  }, [base, unavailable]);
  const post = <T,>(path: string, body: object) =>
    apiFetch<T>(base + path, {
      method: 'POST',
      csrfToken: session?.csrfToken,
      idempotencyKey: newIdempotencyKey(),
      body: JSON.stringify(body),
    });
  const clear = () => {
    say('');
    fail('');
    show('');
  };
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    clear();
    wait(true);
    try {
      await fn();
      refresh();
      try {
        set(await apiFetch<Data>(base + 'operations'));
      } catch {
        fail(unavailable);
      }
    } catch (e) {
      fail(
        e instanceof ApiClientError && e.status === 409
          ? l(
              'Conflit ou action déjà effectuée. Vérifiez les disponibilités.',
              'تعارض أو عملية سبق تنفيذها. راجع المواعيد.',
              'Conflict or action already completed. Check availability.',
            )
          : l(
              'Action impossible. Vérifiez les champs, la date et les droits.',
              'تعذّر التنفيذ. تحقق من البيانات والتاريخ والصلاحيات.',
              'Unable to complete. Check fields, date and permissions.',
            ),
      );
    } finally {
      wait(false);
    }
  }
  const form =
    (fn: (v: Record<string, string>, f: HTMLFormElement) => Promise<void>) =>
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = e.currentTarget;
      void run(() =>
        fn(Object.fromEntries(new FormData(f)) as Record<string, string>, f),
      );
    };
  const invite = async (body: object) =>
    show((await post<{ code: string }>('invitations', body)).code);
  const confirmPerson = () =>
    confirm(
      l(
        'Identité vérifiée en personne ?',
        'هل تحققت من هوية المريض حضوريًا؟',
        'Identity verified in person?',
      ),
    );
  async function admit(body: object) {
    const r = await post<{ number: string; lateMinutes: number }>(
      'check-ins',
      body,
    );
    say(
      r.number +
        ' · ' +
        l(
          'En attente · retard (min)',
          'في الانتظار · التأخر بالدقائق',
          'Waiting · minutes late',
        ) +
        ' ' +
        r.lateMinutes,
    );
    found(undefined);
    pick(undefined);
  }
  const tabs = [
    {
      id: 'staff',
      visible: admin,
      icon: Users,
      label: l('Équipe', 'الفريق', 'Team'),
    },
    {
      id: 'plan',
      visible: admin || roles.includes('doctor'),
      icon: CalendarDays,
      label: l('Planning', 'الجدول', 'Schedule'),
    },
    {
      id: 'desk',
      visible: admin || roles.includes('secretary'),
      icon: ScanLine,
      label: l('Accueil & QR', 'الاستقبال و QR', 'Reception & QR'),
    },
  ];
  const sec = l('Secrétaire', 'سكرتير', 'Secretary'),
    doc = l('Médecin', 'طبيب', 'Doctor'),
    save = l('Enregistrer', 'حفظ', 'Save'),
    name = l('Nom complet', 'الاسم الكامل', 'Full name'),
    reserved = l('Sans rendez-vous', 'حضور مباشر', 'Walk-in');
  const specialties = [...(data?.specialties ?? [])].sort((a,b)=>
    (a['label_'+locale] || a.code || '').localeCompare(b['label_'+locale] || b.code || '',locale));
  const secretaryForm = (member?:Person & {email?:string;role?:string;specialty?:string;fee?:number}) => (
    <form autoComplete="off" onSubmit={form(async (v,f)=>{
      if (v.password !== v.confirmation) {
        fail(l('Les mots de passe ne correspondent pas.','كلمتا المرور غير متطابقتين.','Passwords do not match.'));
        return;
      }
      try {
        if(member) {
          const editable={id:member.id,name:member.name,newName:v.name,email:v.email||undefined,password:v.password||undefined,adminPassword:v.adminPassword};
          if(member.role==='doctor')await post('doctors/edit',{...editable,specialty:v.specialty,fee:Math.round(Number(v.fee)*100)});
          else await post('secretaries/manage',{action:'edit',...editable});
          editSec(null);
          say(l('Compte mis à jour. Reconnexion nécessaire.','تم التعديل. يجب تسجيل الدخول من جديد.','Account updated. Sign in again.'));
        } else {
          await post('secretaries/create',{name:v.name,email:v.email,password:v.password,locale});
          say(l('Compte secrétaire créé.','تم إنشاء حساب السكرتير.','Secretary account created.'));
        }
        f.reset();
      } catch(e) {
        if (!(e instanceof ApiClientError)) throw e;
        if (e.status===409) fail(l('Adresse utilisée, compte partagé ou dossiers actifs incompatibles.','البريد مستخدم أو الحساب مشترك أو توجد مواعيد نشطة تمنع التعديل.','Email in use, shared account, or active visits prevent this change.'));
        else if (e.status===403) fail(l('Vérifiez votre mot de passe administrateur et vos droits.','تحقق من كلمة مرور المدير وصلاحياتك.','Check your admin password and permissions.'));
        else throw e;
      }
    })}>
      <label>{name}<input name="name" defaultValue={member?.name} required minLength={2} maxLength={100}/></label>
      <label>{l('Adresse e-mail','البريد الإلكتروني','Email address')}
        <input name="email" type="email" dir="ltr" defaultValue={member?.email || ''} required={!member || !!member.email} maxLength={160}
          placeholder={member && !member.email ? l('Conserver le login actuel','الاحتفاظ باسم الدخول','Keep current login') : undefined}/>
      </label>
      {member?.role==='doctor'&&<>
        <label>{l('Spécialité','التخصص','Specialty')}<select name="specialty" defaultValue={member.specialty} required>{specialties.map(s=><option key={s.code} value={s.code}>{s['label_'+locale]||s.code}</option>)}</select></label>
        <label>{l('Tarif','السعر','Fee')} (DZD)<input name="fee" type="number" min={0} max={1000000} step="0.01" required defaultValue={Number(member.fee??0)/100}/></label>
      </>}
      <label>{member ? l('Nouveau mot de passe (facultatif, 12 caractères min.)','كلمة مرور جديدة (اختياري، 12 حرفًا على الأقل)','New password (optional, 12 characters minimum)') :
        l('Mot de passe (12 caractères min.)','كلمة المرور (12 حرفًا على الأقل)','Password (12 characters minimum)')}
        <input type="password" name="password" required={!member} autoComplete="new-password" minLength={12} maxLength={128} dir="ltr"/>
      </label>
      <label>{l('Confirmer le mot de passe','تأكيد كلمة المرور','Confirm password')}
        <input type="password" name="confirmation" required={!member} autoComplete="new-password" minLength={12} maxLength={128} dir="ltr"/>
      </label>
      {member && <>
        <label>{l('Votre mot de passe administrateur','كلمة مرور المدير','Your admin password')}
          <input name="adminPassword" type="password" autoComplete="current-password" required dir="ltr"/>
        </label>
        <button type="button" className="cf-btn-secondary" onClick={()=>{clear();editSec(null)}}>{l('Annuler','إلغاء','Cancel')}</button>
      </>}
      <button type="submit" className="cf-btn-primary">{member ? save : l('Créer le compte','إنشاء الحساب','Create account')}</button>
    </form>
  );
  return (
    <section className="ops">
      <div className="switches">
        {tabs
          .filter((x) => x.visible)
          .map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              disabled={!data || busy}
              aria-pressed={tab === id}
              onClick={() => {
                clear();
                editSec(null);
                selectDelete(null);
                open(tab === id ? '' : id);
                pick(undefined);
                found(undefined);
                change(undefined);
                toggle(false);
              }}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {((!data && !error) || busy) && <p role="status">…</p>}
      {note && <p role="status">{note}</p>}
      {code && (
        <aside>
          {l(
            'Code privé à transmettre en main propre · 24 h',
            'سلّم الرمز شخصيًا · صالح 24 ساعة',
            'Private code · hand over in person · 24h',
          )}
          <input
            readOnly
            dir="ltr"
            onFocus={(e) => e.target.select()}
            value={code}
          />
          <button onClick={() => show('')}>
            {l('Masquer', 'إخفاء', 'Hide')}
          </button>
        </aside>
      )}
      {data && tab && (
        <fieldset disabled={busy}>
          {tab === 'staff' && (
            <>
              <details>
                <summary>{l('Créer un compte médecin','إنشاء حساب طبيب','Create doctor account')}</summary>
                <form autoComplete="off" onSubmit={form(async (v,f) => {
                  if (v.password !== v.confirmation) {
                    fail(l('Les mots de passe ne correspondent pas.','كلمتا المرور غير متطابقتين.','Passwords do not match.'));
                    return;
                  }
                  try {
                    await post('doctors/create',{name:v.name,email:v.email,password:v.password,
                      specialty:v.specialty,fee:Math.round(Number(v.fee)*100),locale});
                  } catch(e) {
                    if (!(e instanceof ApiClientError) || e.status !== 409) throw e;
                    fail(l('Adresse déjà utilisée ou spécialité indisponible.','البريد مستخدم أو التخصص غير متاح.','Email already used or specialty unavailable.'));
                    return;
                  }
                  f.reset();
                  say(l('Compte créé. Le médecin peut se connecter avec son e-mail.','تم إنشاء الحساب. يمكن للطبيب الدخول ببريده.','Account created. The doctor can sign in with their email.'));
                })}>
                  <label>{name}<input name="name" required minLength={2} maxLength={100}/></label>
                  <label>{l('Adresse e-mail','البريد الإلكتروني','Email address')}
                    <input name="email" type="email" dir="ltr" required maxLength={160}/>
                  </label>
                  <label>{l('Spécialité','التخصص','Specialty')}
                    <select name="specialty" required>
                      {specialties.map(s => <option key={s.code} value={s.code}>{s['label_'+locale] || s.code}</option>)}
                    </select>
                  </label>
                  <label>{l('Tarif','السعر','Fee')} (DZD)
                    <input type="number" required min={0} max={1000000} step="0.01" name="fee"/>
                  </label>
                  <label>{l('Mot de passe (12 caractères min.)','كلمة المرور (12 حرفًا على الأقل)','Password (12 characters minimum)')}
                    <input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" dir="ltr"/>
                  </label>
                  <label>{l('Confirmer le mot de passe','تأكيد كلمة المرور','Confirm password')}
                    <input name="confirmation" type="password" required minLength={12} maxLength={128} autoComplete="new-password" dir="ltr"/>
                  </label>
                  <button className="cf-btn-primary">{l('Créer le compte','إنشاء الحساب','Create account')}</button>
                </form>
              </details>
              <details>
                <summary>{l('Créer un compte secrétaire','إنشاء حساب سكرتير','Create secretary account')}</summary>
                {secretaryForm()}
              </details>
              <form
                onSubmit={form(async (v, f) => {
                  await invite(
                    doctor
                      ? {
                          role: 'doctor',
                          name: v.name,
                          specialty: v.specialty,
                          fee: Number(v.fee) * 100,
                        }
                      : { role: 'secretary', name: v.name },
                  );
                  f.reset();
                  toggle(false);
                })}
              >
                <label>
                  {name}
                  <input name="name" required minLength={2} />
                </label>
                <label>
                  {l('Rôle', 'الدور', 'Role')}
                  <select
                    value={doctor ? 'doctor' : 'secretary'}
                    onChange={(e) => toggle(e.target.value === 'doctor')}
                  >
                    <option value="secretary">{sec}</option>
                    <option value="doctor">{doc}</option>
                  </select>
                </label>
                {doctor && (
                  <>
                    <label>
                      {l('Spécialité', 'التخصص', 'Specialty')}
                      <select required name="specialty">
                        {specialties.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s['label_' + locale] || s.code}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {l('Tarif', 'السعر', 'Fee')} (DZD)
                      <input required type="number" name="fee" min={0} />
                    </label>
                  </>
                )}
                <button className="cf-btn-primary">
                  {l('Inviter', 'دعوة', 'Invite')}
                </button>
              </form>
              {[
                ...data.pending.map((p) => ({ ...p, status: 'pending',email:undefined })),
                ...data.members,
              ].map((m) => {
                const pending = m.status === 'pending',
                  active = m.status === 'active';
                return (
                  <div className="oprow" key={m.id + m.role}>
                    <span>
                      <b>{m.name}</b> · {m.role === 'doctor' ? doc : sec} ·{' '}
                      {pending
                        ? l('Invitation', 'دعوة', 'Pending')
                        : active
                          ? l('Actif', 'نشط', 'Active')
                          : l('Suspendu', 'معلّق', 'Suspended')}
                    </span>
                    <button
                      className="cf-btn-secondary"
                      onClick={() =>
                        confirm(m.name + ' ?') &&
                        run(async () => {
                          await post('members', {
                            id: m.id,
                            status: pending
                              ? 'revoked'
                              : active
                                ? 'suspended'
                                : 'active',
                          });
                        })
                      }
                    >
                      {pending
                        ? l('Révoquer', 'سحب', 'Revoke')
                        : active
                          ? l('Suspendre', 'تعليق', 'Suspend')
                          : l('Réactiver', 'إعادة تفعيل', 'Resume')}
                    </button>
                    {!pending && (m.role === 'secretary'||m.role === 'doctor') && (
                      <button type="button" className="cf-btn-secondary" onClick={()=>{
                        clear();selectDelete(null);editSec(m.id);
                      }}>{l('Modifier','تعديل','Edit')}</button>
                    )}
                    {!pending && (
                      <button type="button" className="cf-btn-secondary" style={{color:'#b42318'}}
                        onClick={()=>{ clear(); editSec(null); selectDelete(m.id); }}>
                        {l('Supprimer le compte','حذف الحساب','Delete account')}
                      </button>
                    )}
                    {!pending && editingSec===m.id && (
                      <div style={{width:'100%'}}>{secretaryForm(m)}</div>
                    )}
                    {!pending && deleting === m.id && (
                      <div style={{width:'100%'}}>
                        <p>{l('Suppression irréversible. Les consultations passées sont conservées. Saisissez le nom exact : ',
                          'الحذف نهائي. يبقى سجل الزيارات السابقة. اكتب الاسم كما يظهر هنا: ',
                          'Permanent deletion. Past visits are retained. Type this exact name: ')}<strong>{m.name}</strong></p>
                        <form autoComplete="off" onSubmit={form(async(v,f)=>{
                          if(v.name?.trim()!==m.name){
                            fail(l('Nom incorrect.','الاسم غير مطابق.','Name does not match.'));
                            return;
                          }
                          f.reset();
                          try {
                            await post(m.role==='secretary'?'secretaries/manage':'doctors/delete',{
                              ...(m.role==='secretary'?{action:'delete'}:{}),id:m.id,name:v.name?.trim(),adminPassword:v.adminPassword,permanent:true});
                          } catch(e) {
                            if (!(e instanceof ApiClientError)) throw e;
                            if(e.status===409) {
                              fail(l('Suppression bloquée. Vérifiez les comptes partagés, les rendez-vous en cours et les plages ouvertes.',
                                'تعذر الحذف. تحقق من ارتباط الحساب بعيادة أو دور آخر والمواعيد النشطة والفترات المفتوحة.',
                                'Deletion blocked. Check shared accounts, active visits and open shifts.'));
                              return;
                            }
                            if(e.status===403) {
                              fail(l('Vérifiez votre mot de passe administrateur et vos droits.','تحقق من كلمة مرور المدير وصلاحياتك.','Check your admin password and permissions.'));
                              return;
                            }
                            throw e;
                          }
                          selectDelete(null);
                          say(l('Compte supprimé.','تم حذف الحساب.','Account deleted.'));
                        })}>
                          <label>{name}<input name="name" required autoComplete="off"/></label>
                          <label>{l('Votre mot de passe administrateur','كلمة مرور المدير','Your admin password')}
                            <input type="password" required name="adminPassword" autoComplete="current-password" dir="ltr"/>
                          </label>
                          <button type="button" className="cf-btn-secondary" onClick={()=>{clear(); selectDelete(null);}}>
                            {l('Annuler','إلغاء','Cancel')}
                          </button>
                          <button type="submit" className="cf-btn-primary" style={{background:'#b42318'}}>
                            {l('Supprimer définitivement','تأكيد الحذف النهائي','Permanently delete')}
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
          {tab === 'plan' && (
            <>
              <p>
                {l(
                  'Heure d’Alger · Les dernières places sont réservées à l’accueil.',
                  'بتوقيت الجزائر · آخر المقاعد مخصصة للحضور المباشر.',
                  'Algiers time · Last places reserved for walk-ins.',
                )}{' '}
                <bdi>{day(data.now)}</bdi>
              </p>
              <form
                id="shift"
                key={edit?.id || 'new'}
                onSubmit={form(async (v, f) => {
                  const at = (time: string) =>
                    v.date + 'T' + time + ':00+01:00';
                  if (!!v.pause !== !!v.resume) throw Error();
                  await post('shifts', {
                    affiliationId: v.doctor,
                    roomId: v.room,
                    localDate: v.date,
                    startsAt: at(v.start ?? ''),
                    endsAt: at(v.end ?? ''),
                    durationMinutes: Number(v.minutes),
                    cap: Number(v.cap),
                    reservedCount: Number(v.reserve),
                    weeks: Number(v.weeks),
                    breaks: v.pause
                      ? [{ startsAt: at(v.pause), endsAt: at(v.resume ?? '') }]
                      : [],
                    replaceId: edit?.id,
                  });
                  change(undefined);
                  f.reset();
                  say(
                    l('Planning enregistré', 'تم حفظ الجدول', 'Schedule saved'),
                  );
                })}
              >
                <label>
                  {doc}
                  <select
                    name="doctor"
                    required
                    defaultValue={edit?.affiliation_id}
                  >
                    {data.doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {l('Salle', 'القاعة', 'Room')}
                  <select name="room" required defaultValue={edit?.room_id}>
                    {data.rooms.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {l('Date', 'التاريخ', 'Date')}
                  <input
                    type="date"
                    name="date"
                    min={day(data.now)}
                    defaultValue={day(edit?.starts_at || data.now)}
                    required
                  />
                </label>
                {Object.entries({
                  start: [
                    l('Début', 'البداية', 'Start'),
                    edit ? hm(edit.starts_at) : '09:00',
                  ],
                  end: [
                    l('Fin', 'النهاية', 'End'),
                    edit ? hm(edit.ends_at) : '12:00',
                  ],
                  pause: [
                    l('Pause', 'بداية الاستراحة', 'Break from'),
                    edit?.breaks?.length ? hm(edit.breaks[0]!.start) : '',
                  ],
                  resume: [
                    l('Reprise', 'نهاية الاستراحة', 'Break to'),
                    edit?.breaks?.length ? hm(edit.breaks[0]!.end) : '',
                  ],
                }).map(([k, [title, value]]) => (
                  <label key={k}>
                    {title}
                    <input
                      name={k}
                      type="time"
                      required={k === 'start' || k === 'end'}
                      defaultValue={value}
                    />
                  </label>
                ))}
                {Object.entries({
                  minutes: [
                    l('Durée (min)', 'المدة بالدقائق', 'Minutes'),
                    edit?.duration_min ?? 30,
                    5,
                    180,
                  ],
                  cap: [
                    l('Capacité', 'السعة', 'Capacity'),
                    edit?.cap ?? 6,
                    1,
                    200,
                  ],
                  reserve: [reserved, edit?.reserved_count ?? 0, 0, 100],
                  weeks: [
                    l('Semaines', 'عدد الأسابيع', 'Weeks'),
                    1,
                    1,
                    edit ? 1 : 12,
                  ],
                }).map(([k, [title, value, min, max]]) => (
                  <label key={k}>
                    {title}
                    <input
                      type="number"
                      required
                      name={k}
                      min={min}
                      max={max}
                      defaultValue={value}
                    />
                  </label>
                ))}
                <button className="cf-btn-primary">{save}</button>
                {edit && (
                  <button type="button" onClick={() => change(undefined)}>
                    {l('Annuler', 'إلغاء', 'Cancel')}
                  </button>
                )}
              </form>
              {data.shifts.map((s) => (
                <div className="oprow" key={s.id}>
                  <span>
                    <b>{s.name}</b> · {s.code}
                    <br />
                    <bdi>
                      {stamp(s.starts_at)} – {hm(s.ends_at)}
                    </bdi>{' '}
                    ·{' '}
                    <bdi>
                      {s.booked}/{s.cap}
                    </bdi>
                  </span>
                  {!Number(s.booked) && (
                    <>
                      <button
                        className="cf-btn-secondary"
                        disabled={(s.breaks?.length ?? 0) > 1}
                        onClick={() => {
                          change(s);
                          document.getElementById('shift')?.scrollIntoView();
                        }}
                      >
                        {l('Modifier', 'تعديل', 'Edit')}
                      </button>
                      <button
                        className="cf-btn-danger"
                        onClick={() =>
                          confirm(stamp(s.starts_at) + ' ?') &&
                          run(async () => {
                            await post('shifts/close', { id: s.id });
                            change(undefined);
                          })
                        }
                      >
                        {l('Fermer', 'إغلاق', 'Close')}
                      </button>
                    </>
                  )}
                </div>
              ))}
            </>
          )}
          {tab === 'desk' && (
            <>
              <label>
                {l(
                  'Scanner une photo du QR le jour du rendez-vous',
                  'مسح صورة الرمز يوم الموعد',
                  'Scan QR photo on appointment day',
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file)
                      void run(async () =>
                        admit({ token: await readQr(file) }),
                      );
                  }}
                />
              </label>
              <form
                onSubmit={form(async (v) => {
                  pick(undefined);
                  found(undefined);
                  found(await post<Match>('lookup', { q: v.q }));
                })}
              >
                <label>
                  {l(
                    'Nom, téléphone ou dossier',
                    'الاسم أو الهاتف أو رقم الملف',
                    'Name, phone or file number',
                  )}
                  <input required minLength={2} name="q" />
                </label>
                <button className="cf-btn-primary">
                  {l('Rechercher', 'بحث', 'Search')}
                </button>
              </form>
              {matches && !matches.people.length && (
                <p>{l('Aucun résultat', 'لا توجد نتائج', 'No results')}</p>
              )}
              {matches?.people.map((p) => (
                <button
                  className="cf-btn-secondary"
                  key={p.id}
                  onClick={() => {
                    clear();
                    pick(p);
                  }}
                >
                  {p.name} · {p.number} {p.suffix && ' •••' + p.suffix}
                </button>
              ))}
              <details>
                <summary>
                  {l(
                    'Nouveau dossier sans compte',
                    'ملف جديد دون حساب',
                    'New file without account',
                  )}
                </summary>
                <form
                  onSubmit={form(async (v, f) => {
                    const p = await post<Patient>('patients', {
                      fullName: v.fullName,
                      phone: v.phone || undefined,
                    });
                    found(undefined);
                    pick(p);
                    f.reset();
                    f.closest('details')?.removeAttribute('open');
                  })}
                >
                  <label>
                    {name}
                    <input required name="fullName" minLength={2} />
                  </label>
                  <label>
                    {l(
                      'Téléphone facultatif',
                      'الهاتف اختياري',
                      'Optional phone',
                    )}
                    <input name="phone" type="tel" minLength={6} />
                  </label>
                  <button className="cf-btn-primary">{save}</button>
                </form>
              </details>
              {person && (
                <article key={person.id}>
                  <div className="oprow">
                    <strong>
                      {person.name} · {person.number}
                    </strong>
                    <button
                      className="cf-btn-secondary"
                      onClick={() =>
                        confirmPerson() &&
                        run(() =>
                          invite({
                            role: 'patient',
                            patientId: person.id,
                            verified: true,
                          }),
                        )
                      }
                    >
                      {l('Inviter le patient', 'دعوة المريض', 'Invite patient')}
                    </button>
                  </div>
                  <form
                    onSubmit={form(async (v) => {
                      const s = data.slots.find((a) => a.id === v.slot)!;
                      const r = await post<{
                        id: string;
                        ticketNumber: string;
                      }>('bookings', {
                        slotId: s.id,
                        serviceId: s.service,
                        patientId: person.id,
                        source: v.source,
                      });
                      say(r.ticketNumber);
                      found({
                        people: [person],
                        visits: [
                          ...(matches?.visits ?? []),
                          {
                            id: r.id,
                            name: s.name,
                            ticket_number: r.ticketNumber,
                            starts_at: s.starts_at,
                            patient_id: person.id,
                          },
                        ],
                      });
                    })}
                  >
                    <label>
                      {l('Canal', 'القناة', 'Channel')}
                      <select name="source">
                        <option value="walk_in">{reserved}</option>
                        <option value="phone">
                          {l('Téléphone', 'الهاتف', 'Phone')}
                        </option>
                      </select>
                    </label>
                    <label>
                      {l('Créneau', 'الموعد', 'Slot')}
                      <select name="slot" required defaultValue="">
                        <option value="">—</option>
                        {data.slots.map((s) => (
                          <option key={s.id} value={s.id}>
                            {stamp(s.starts_at)} · {s.name}{' '}
                            {s.channel === 'reserved_walk_in' ? reserved : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="cf-btn-primary">
                      {l('Réserver', 'حجز', 'Book')}
                    </button>
                  </form>
                  {matches?.visits
                    .filter((v) => v.patient_id === person.id)
                    .map((v) => (
                      <div className="oprow" key={v.id}>
                        <span>
                          {v.ticket_number} · <bdi>{stamp(v.starts_at)}</bdi> ·{' '}
                          {v.name}
                        </span>
                        <Ticket
                          appointmentId={v.id}
                          clinicId={clinic}
                          locale={locale}
                        />
                        <button
                          className="cf-btn-secondary"
                          disabled={day(v.starts_at) !== day(data.now)}
                          onClick={() =>
                            confirmPerson() &&
                            run(() =>
                              admit({ appointmentId: v.id, verified: true }),
                            )
                          }
                        >
                          {l(
                            'Arrivée manuelle',
                            'تسجيل وصول يدوي',
                            'Manual arrival',
                          )}
                        </button>
                      </div>
                    ))}
                </article>
              )}
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}
