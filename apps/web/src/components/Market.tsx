'use client';
import { WILAYAS } from '@cliniflow/contracts';
import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CalendarClock,
  Building2,
  ChartNoAxesCombined,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { Locale, BookingResponse } from '@cliniflow/contracts';
import {
  apiFetch,
  newIdempotencyKey,
  formatLocalTime,
  formatLocalDate,
} from '@/lib/api';
import { useAuth } from './AuthProvider';
import { words } from './Tickets';

type Props = { locale: Locale };
type Slot = {
  slot: string;
  service: string;
  start: string;
  clinic: string;
  doctor: string;
  fee: number;
};
type News = {
  enabled: boolean;
  reminders: { id: string; clinic: string; start: string }[];
  entries: (Slot & { state: string; expiry: string; id: string })[];
  family: { name: string; mine: boolean; accepted: boolean; id: string }[];
  shared: { relative: string; starts_at: string; clinic: string }[];
};
type Application = {
  id: string;
  name: string;
  wilaya: string;
  commune: string;
  address: string;
  reason: string;
  status: string;
  applicant: string;
};
type Metrics = {
  day: string;
  booked: number;
  completed: number;
  cancelled: number;
  absent: number;
  arrivals: number;
};
function useMarket(locale: Locale) {
  const { session } = useAuth(),
    l = words(locale);
  const [busy, wait] = useState(false),
    [error, fail] = useState('');
  const stamp = (s: string) =>
    formatLocalDate(s, locale, 'Africa/Algiers') +
    ' · ' +
    formatLocalTime(s, 'Africa/Algiers');
  const slot = (s: Slot) =>
    stamp(s.start) +
    ' · ' +
    s.clinic +
    ' · ' +
    s.doctor +
    ' · ' +
    (s.fee / 100).toFixed(2) +
    ' DZD';
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    wait(true);
    fail('');
    try {
      await fn();
    } catch {
      fail(
        l(
          'Opération impossible. Actualisez et réessayez.',
          'تعذّر التنفيذ. حدّث البيانات وحاول مجددًا.',
          'Unable to complete. Refresh and retry.',
        ),
      );
    } finally {
      wait(false);
    }
  };
  const post = (path: string, data: object) =>
    apiFetch(path, {
      method: 'POST',
      body: JSON.stringify(data),
      csrfToken: session?.csrfToken,
      idempotencyKey: newIdempotencyKey(),
    });
  const notice = error ? (
    <p role="alert">{error}</p>
  ) : busy ? (
    <small role="status">…</small>
  ) : null;
  const empty = l('Aucun résultat', 'لا توجد نتائج', 'No results');
  const update = l('Actualiser', 'تحديث', 'Refresh');
  return { l, slot, stamp, run, busy, notice, post, empty, update, session };
}
export function Registration({
  locale,
  expanded = false,
}: Props & { expanded?: boolean }) {
  const { l, run, busy, notice, post, session, update, empty } =
    useMarket(locale);
  const [items, set] = useState<Application[]>(),
    operator = session?.isOperator;
  const load = async () =>
    set(await apiFetch<Application[]>('/clinic-requests'));
  const [open, toggle] = useState(expanded);
  useEffect(() => {
    if (open) void run(load);
  }, [open]);
  const labels: Record<string, string> = {
    name: l('Clinique', 'اسم العيادة', 'Clinic'),
    wilaya: l('Wilaya', 'الولاية', 'Wilaya'),
    commune: l('Commune', 'البلدية', 'Municipality'),
    address: l('Adresse', 'العنوان', 'Address'),
    pending: l('En attente', 'قيد المراجعة', 'Pending'),
    approved: l('Approuvée', 'مقبولة', 'Approved'),
    rejected: l('Refusée', 'مرفوضة', 'Rejected'),
  };
  return (
    <details
      className="chart market register"
      open={open}
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary>
        <Building2 size={20} />
        {operator
          ? l(
              'Demandes de publication',
              'مراجعة طلبات العيادات',
              'Clinic reviews',
            )
          : l('Inscrire une clinique', 'تسجيل عيادة', 'Register a clinic')}
      </summary>
      <fieldset disabled={busy} className="chartBody">
        {!operator && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              void run(async () => {
                await post(
                  '/clinic-requests',
                  Object.fromEntries(new FormData(f)),
                );
                f.reset();
                await load();
              });
            }}
          >
            <div className="chartGrid">
              {['name', 'wilaya', 'commune', 'address'].map((k) => (
                <label key={k}>
                  {labels[k]}
                  {k === 'wilaya' ? (
                    <select name={k} defaultValue="" required>
                      <option value="" disabled>
                        {l(
                          'Choisir une wilaya',
                          'اختر الولاية',
                          'Choose a wilaya',
                        )}
                      </option>
                      {WILAYAS.map((w) => (
                        <option key={w.code} value={w.name}>
                          {w.code} · {locale === 'ar' ? w.ar : w.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input name={k} minLength={2} maxLength={150} required />
                  )}
                </label>
              ))}
            </div>
            <button className="cf-btn-primary">
              {l('Soumettre', 'إرسال للمراجعة', 'Submit for review')}
            </button>
          </form>
        )}
        <button className="cf-btn-secondary" onClick={() => run(load)}>
          <RefreshCw size={15} />
          {update}
        </button>
        {notice}
        {!items?.length && operator && items && <p>{empty}</p>}
        {items?.map((x) => (
          <article className="marketLine" key={x.id}>
            <span>
              <b>
                {x.name} · {labels[x.status]}
              </b>
              <small>
                {x.applicant} · {x.address} · {x.commune} · {x.wilaya}
              </small>
              {x.reason}
            </span>
            {x.status === 'pending' &&
              operator &&
              [true, false].map((approve) => (
                <button
                  className={approve ? 'cf-btn-primary' : 'cf-btn-danger'}
                  key={String(approve)}
                  onClick={() => {
                    const reason = prompt(
                      l(
                        'Motif de la décision',
                        'سبب القرار',
                        'Decision reason',
                      ) + ' (2–150)',
                    )?.trim();
                    if (reason)
                      void run(async () => {
                        await post('/clinic-requests/' + x.id + '/review', {
                          reason,
                          approve,
                        });
                        await load();
                      });
                  }}
                >
                  {approve
                    ? l('Approuver', 'موافقة', 'Approve')
                    : l('Refuser', 'رفض', 'Reject')}
                </button>
              ))}
            {!operator && x.status === 'approved' && (
              <button
                className="cf-btn-secondary"
                onClick={() => location.reload()}
              >
                {l(
                  'Accéder à la clinique',
                  'فتح مساحة العيادة',
                  'Open workspace',
                )}
              </button>
            )}
          </article>
        ))}
      </fieldset>
    </details>
  );
}
export function Analytics({ locale, clinic }: Props & { clinic: string }) {
  const { l, notice, run, busy, update } = useMarket(locale),
    [days, choose] = useState(7),
    [data, set] = useState<Metrics[]>();
  const load = async (n: number) => {
    set(undefined);
    choose(n);
    set(
      await apiFetch<Metrics[]>('/clinics/' + clinic + '/analytics?days=' + n),
    );
  };
  const labels = {
    booked: l('Rendez-vous', 'المواعيد', 'Appointments'),
    arrivals: l('Arrivées', 'الحضور', 'Arrivals'),
    completed: l('Terminés', 'المكتملة', 'Completed'),
    absent: l('Absences', 'الغياب', 'No-shows'),
    cancelled: l('Annulés', 'الملغاة', 'Cancelled'),
  };
  const peak = Math.max(1, ...(data ?? []).map((x) => x.booked));
  return (
    <details
      className="chart market analytics"
      onToggle={(e) => {
        if (e.currentTarget.open) void run(() => load(days));
      }}
    >
      <summary>
        <ChartNoAxesCombined size={20} />
        {l('Activité de la clinique', 'إحصائيات العيادة', 'Clinic analytics')}
      </summary>
      <fieldset disabled={busy} className="chartBody">
        <div className="chartHead">
          {[7, 30, 90].map((n) => (
            <button
              key={n}
              className={days === n ? 'cf-btn-primary' : 'cf-btn-secondary'}
              onClick={() => run(() => load(n))}
            >
              {n} {l('jours', 'يوم', 'days')}
            </button>
          ))}
          <button
            className="cf-btn-secondary"
            aria-label={update}
            onClick={() => run(() => load(days))}
          >
            <RefreshCw size={16} />
          </button>
        </div>
        {notice}
        {data && (
          <>
            <small>
              {data[0]?.day} — {data.at(-1)?.day} · Africa/Algiers
            </small>
            <div className="cashgrid">
              {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
                <div key={k}>
                  {labels[k]}
                  <strong>{data.reduce((s, d) => s + d[k], 0)}</strong>
                </div>
              ))}
            </div>
            <div className="trend" aria-label={labels.booked}>
              {data.map((d) => (
                <div
                  key={d.day}
                  title={d.day + ' · ' + d.booked}
                  aria-label={d.day + ' · ' + d.booked}
                  role="img"
                  style={{ height: Math.max(2, (100 * d.booked) / peak) + '%' }}
                />
              ))}
            </div>
            <small>
              {l(
                'Total par date de rendez-vous, annulations incluses.',
                'إجمالي المواعيد حسب التاريخ، بما فيها الملغاة.',
                'Appointments by date, including cancellations.',
              )}
            </small>
          </>
        )}
      </fieldset>
    </details>
  );
}
export function Move({
  locale,
  visit,
  refresh,
}: Props & { visit: BookingResponse; refresh: () => void }) {
  const { l, run, busy, notice, slot, post, empty } = useMarket(locale);
  const dialog = useRef<HTMLDialogElement>(null),
    [items, set] = useState<Slot[]>();
  const base = '/me/bookings/' + visit.id;
  return (
    <div className="market">
      <button
        className="cf-btn-secondary"
        onClick={() => {
          dialog.current?.showModal();
          set(undefined);
          void run(async () => set(await apiFetch<Slot[]>(base + '/options')));
        }}
      >
        <CalendarClock size={16} />
        {l('Déplacer', 'تغيير الموعد', 'Reschedule')}
      </button>
      <dialog className="choices" ref={dialog}>
        <h2>
          {l(
            'Choisir un nouveau créneau',
            'اختيار موعد جديد',
            'Choose another time',
          )}{' '}
          · <bdi>{visit.ticketNumber}</bdi>
        </h2>
        <p>
          {l(
            'Votre rendez-vous est conservé en cas d’échec.',
            'يبقى موعدك الأصلي إذا تعذّر النقل.',
            'Your original booking stays if the change fails.',
          )}
        </p>
        {notice}
        {items?.length === 0 && <p>{empty}</p>}
        {items?.map((s) => (
          <button
            disabled={busy}
            key={s.slot}
            className="choice"
            onClick={() => {
              if (confirm(slot(s) + ' ?'))
                void run(async () => {
                  await post(base + '/reschedule', {
                    slotId: s.slot,
                    serviceId: s.service,
                    revision: visit.revision,
                  });
                  dialog.current?.close();
                  refresh();
                });
            }}
          >
            {slot(s)}
          </button>
        ))}
        <button
          className="cf-btn-secondary"
          onClick={() => dialog.current?.close()}
        >
          {l('Fermer', 'إغلاق', 'Close')}
        </button>
      </dialog>
    </div>
  );
}
export function Personal({ locale, refresh }: Props & { refresh: () => void }) {
  const { l, stamp, run, busy, notice, post, slot, empty, update } =
    useMarket(locale);
  const [data, set] = useState<News>(),
    [version, reload] = useState(0),
    [slots, results] = useState<Slot[]>(),
    [offline, lost] = useState(false);
  useEffect(() => {
    let live = true,
      timer: number;
    async function load() {
      try {
        const d = await apiFetch<News>('/me/updates');
        if (live) {
          set(d);
          lost(false);
        }
      } catch {
        if (live) {
          set(undefined);
          lost(true);
        }
      }
      if (live) timer = window.setTimeout(load, 15000);
    }
    void load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [version]);
  const sync = () => reload((n) => n + 1);
  const change = (path: string, body: object = {}, after?: () => void) =>
    run(async () => {
      try {
        await post('/me/' + path, body);
        after?.();
      } finally {
        sync();
      }
    });
  const leave = l('Retirer', 'إزالة', 'Remove');
  return (
    <section className="market personalMarket">
      {offline && (
        <p role="alert">
          {l('Reconnexion…', 'إعادة الاتصال…', 'Reconnecting…')}
        </p>
      )}
      {notice}
      {data && (
        <>
          {data.reminders.map((r) => (
            <p className="news" key={r.id}>
              <Bell size={17} />
              {l('Rappel', 'تذكير', 'Reminder')} · {r.clinic} · {stamp(r.start)}
            </p>
          ))}
          {data.entries.map((e) => (
            <div
              className={'marketLine ' + (e.state === 'offered' ? 'offer' : '')}
              key={e.id}
            >
              <span>
                <b>
                  {e.state === 'offered'
                    ? l('Offre jusqu’au ', 'العرض متاح حتى ', 'Offer until ') +
                      stamp(e.expiry)
                    : l('Liste d’attente', 'قائمة الانتظار', 'Waitlisted')}
                </b>
                <small>{slot(e)}</small>
              </span>
              {e.state === 'offered' && (
                <button
                  disabled={busy}
                  className="cf-btn-primary"
                  onClick={() =>
                    confirm(slot(e) + ' ?') &&
                    change('waitlist/' + e.id + '/claim', {}, refresh)
                  }
                >
                  {l('Confirmer', 'تأكيد الحجز', 'Claim')}
                </button>
              )}
              <button
                disabled={busy}
                className="cf-btn-secondary"
                onClick={() => change('waitlist/' + e.id + '/leave')}
              >
                {leave}
              </button>
            </div>
          ))}
          <details className="chart">
            <summary>
              <CalendarClock size={19} />
              {l(
                'Liste d’attente et rappels',
                'قائمة الانتظار والتذكيرات',
                'Waitlist & reminders',
              )}
            </summary>
            <fieldset className="chartBody" disabled={busy}>
              <label className="switchNote">
                <input
                  type="checkbox"
                  checked={data.enabled}
                  onChange={(e) =>
                    change('reminders', { enabled: e.target.checked })
                  }
                />
                {l(
                  'Rappel ici dans les 24 h avant la visite',
                  'تذكير هنا خلال 24 ساعة قبل الموعد',
                  'Show reminders here within 24 hours of a visit',
                )}
              </label>
              <p>
                {l(
                  'Créneaux complets · offre de 10 minutes maximum.',
                  'المواعيد الممتلئة · العرض متاح لعشر دقائق كحد أقصى.',
                  'Full slots · offers last up to 10 minutes.',
                )}
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const q = String(new FormData(e.currentTarget).get('q'));
                  void run(async () =>
                    results(
                      await apiFetch<Slot[]>(
                        '/me/waitlist/slots?q=' + encodeURIComponent(q),
                      ),
                    ),
                  );
                }}
              >
                <input
                  name="q"
                  placeholder={l(
                    'Clinique, médecin ou wilaya',
                    'العيادة أو الطبيب أو الولاية',
                    'Clinic, doctor or wilaya',
                  )}
                />
                <button className="cf-btn-primary">
                  {l('Rechercher', 'بحث', 'Search')}
                </button>
              </form>
              {slots?.length === 0 && <p>{empty}</p>}
              {slots?.map((s) => (
                <div className="marketLine" key={s.slot + s.service}>
                  <span>{slot(s)}</span>
                  <button
                    className="cf-btn-secondary"
                    onClick={() =>
                      change(
                        'waitlist',
                        { slotId: s.slot, serviceId: s.service },
                        () => results(undefined),
                      )
                    }
                  >
                    {l('Rejoindre', 'انضمام', 'Join')}
                  </button>
                </div>
              ))}
            </fieldset>
          </details>
          <details className="chart">
            <summary>
              <Users size={19} />
              {l('Famille', 'الحسابات العائلية', 'Family')} (
              {data.family.length})
            </summary>
            <fieldset className="chartBody" disabled={busy}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  const identifier = String(new FormData(f).get('identifier'));
                  if (confirm(identifier + ' ?'))
                    void change('family', { identifier, consent: true }, () =>
                      f.reset(),
                    );
                }}
              >
                <input
                  name="identifier"
                  required
                  minLength={2}
                  placeholder={l(
                    'Identifiant du proche',
                    'معرّف حساب القريب',
                    'Relative’s username',
                  )}
                />
                <label className="switchNote">
                  <input required type="checkbox" />
                  {l(
                    'Partager uniquement les horaires et cliniques de mes prochains rendez-vous après acceptation.',
                    'أوافق على مشاركة أوقات مواعيدي القادمة وأسماء العيادات فقط بعد قبول الدعوة.',
                    'Share only future appointment times and clinic names after acceptance.',
                  )}
                </label>
                <button className="cf-btn-primary">
                  {l('Inviter', 'دعوة', 'Invite')}
                </button>
              </form>
              <button className="cf-btn-secondary" onClick={sync}>
                {update}
              </button>
              {data.family.map((f) => (
                <div className="marketLine" key={f.id}>
                  <span>
                    {f.name} ·{' '}
                    {f.mine
                      ? l('Envoyée', 'صادرة', 'Outgoing')
                      : l('Reçue', 'واردة', 'Incoming')}{' '}
                    ·{' '}
                    {f.accepted
                      ? l('Active', 'نشطة', 'Active')
                      : l('En attente', 'معلّقة', 'Pending')}
                  </span>
                  {!f.mine && !f.accepted && (
                    <button
                      className="cf-btn-primary"
                      onClick={() => change('family/' + f.id, { accept: true })}
                    >
                      {l('Accepter', 'قبول', 'Accept')}
                    </button>
                  )}
                  <button
                    className="cf-btn-danger"
                    onClick={() => change('family/' + f.id, { accept: false })}
                  >
                    {leave}
                  </button>
                </div>
              ))}
              {data.shared.map((s, i) => (
                <p key={i} className="news">
                  {s.relative} · {s.clinic} · {stamp(s.starts_at)}
                </p>
              ))}
            </fieldset>
          </details>
        </>
      )}
    </section>
  );
}
