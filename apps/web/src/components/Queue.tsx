'use client';
import { useEffect, useState } from 'react';
import { Radio, Monitor, Volume2, UsersRound } from 'lucide-react';
import type { Locale } from '@cliniflow/contracts';
import { apiFetch, formatLocalTime } from '@/lib/api';
import { words } from './Tickets';
import { useAuth } from './AuthProvider';
type Visit = {
  id: string;
  revision: number;
  doctor: string;
  status: string;
  priority: string;
  number: string;
  room: string;
  arrival: string | null;
  late: number | null;
  eligible: boolean;
  start: string;
};
type Board = {
  doctors: { id: string; name: string; mine: boolean; duty: string }[];
  visits: Visit[];
};
function useLive<T>(path: string, version: number) {
  const [data, set] = useState<T>(),
    [lost, fail] = useState(false);
  useEffect(() => {
    let active = true,
      timer: number;
    const controller = new AbortController();
    async function load() {
      try {
        const result = await apiFetch<T>(path, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(5000),
          ]),
        });
        if (active) {
          set(result);
          fail(false);
        }
      } catch {
        if (active) {
          set(undefined);
          fail(true);
        }
      }
      if (active) timer = window.setTimeout(load, 2400);
    }
    void load();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, version]);
  return { data, lost };
}
export function Queue({
  locale,
  clinic,
  roles,
}: {
  locale: Locale;
  clinic: string;
  roles: string[];
}) {
  const { session } = useAuth(),
    l = words(locale),
    base = '/clinics/' + clinic;
  const [version, reload] = useState(0),
    [busy, wait] = useState(false),
    [failed, fail] = useState(false),
    [code, setCode] = useState('');
  const { data, lost } = useLive<Board>(base + '/queue', version);
  const labels: Record<string, string> = {
    off: l('Hors service', 'خارج الدوام', 'Off duty'),
    available: l('Disponible', 'متاح', 'Available'),
    break: l('Pause', 'استراحة', 'On break'),
    delayed: l('En retard', 'متأخر', 'Delayed'),
    operating: l('Au bloc', 'في الجراحة', 'Operating'),
    waiting: l('En attente', 'في الانتظار', 'Waiting'),
    confirmed: l('À venir', 'لم يصل', 'Expected'),
    called: l('Appelé', 'تم النداء', 'Called'),
    consulting: l('En consultation', 'داخل العيادة', 'Consulting'),
    no_show: l('Absent', 'غياب', 'No-show'),
    start: l('Commencer', 'بدء الفحص', 'Start consultation'),
    recall: l('Rappeler', 'إعادة النداء', 'Recall'),
    defer: l('Reporter de 5 min', 'تأجيل 5 دقائق', 'Defer 5 min'),
    complete: l('Terminer', 'إنهاء الفحص', 'Finish visit'),
    reinstate: l('Réintégrer', 'إعادة للدور', 'Reinstate'),
    approve: l('Accorder la priorité', 'قبول الأولوية', 'Approve priority'),
    decline: l('Refuser', 'رفض', 'Decline'),
  };
  async function send(path: string, input: object) {
    if (busy) return;
    wait(true);
    fail(false);
    try {
      const result = await apiFetch<{ code?: string }>(base + path, {
        method: 'POST',
        csrfToken: session?.csrfToken,
        body: JSON.stringify(input),
      });
      if (path === '/display/pair') setCode(result.code || '');
    } catch {
      fail(true);
    } finally {
      wait(false);
      reload((x) => x + 1);
    }
  }
  function action(v: Visit, a: string) {
    let reason: string | undefined;
    if (['approve', 'decline', 'no_show', 'defer', 'reinstate'].includes(a)) {
      reason = prompt(
        l(
          'Motif obligatoire (2–200 caractères)',
          'سبب القرار مطلوب (2–200 حرف)',
          'Reason required (2–200 characters)',
        ),
      )?.trim();
      if (!reason) return;
    }
    void send('/visits/' + v.id + '/actions', {
      action: a,
      revision: v.revision,
      reason,
    });
  }
  return (
    <section className="livepanel">
      <header>
        <h2>
          <Radio size={22} />
          {l('File en direct', 'طابور الانتظار', 'Live queue')}
        </h2>
        <span>
          {lost
            ? l('Reconnexion…', 'إعادة الاتصال…', 'Reconnecting…')
            : data
              ? l('En direct', 'مباشر', 'Live')
              : '…'}
        </span>
      </header>
      {failed && (
        <p role="alert">
          {l(
            'Action refusée. Vérifiez la file et réessayez.',
            'تعذّر التنفيذ. راجع الطابور وحاول مجددًا.',
            'Action refused. Check the queue and retry.',
          )}
        </p>
      )}
      {data && (
        <fieldset disabled={busy}>
          {data.doctors
            .filter(
              (d) =>
                roles.includes('clinic_admin') ||
                roles.includes('secretary') ||
                d.mine,
            )
            .map((d) => {
              const mine = d.mine && roles.includes('doctor');
              const visits = data.visits.filter((v) => v.doctor === d.id),
                waiting = visits.filter((v) => v.status === 'waiting'),
                up = waiting.find((v) => v.eligible),
                current = visits.find((v) =>
                  ['called', 'consulting'].includes(v.status),
                );
              const row = (v: Visit) => {
                const buttons =
                  v.status === 'called'
                    ? ['start', 'recall', 'defer', 'no_show']
                    : v.status === 'consulting'
                      ? ['complete']
                      : v.status === 'confirmed' && v.eligible
                        ? ['no_show']
                        : v.status === 'no_show'
                          ? ['reinstate']
                          : v.priority === 'requested' && v.status === 'waiting'
                            ? ['approve', 'decline']
                            : [];
                return (
                  <div className="qline" key={v.id}>
                    <b dir="ltr">{v.number}</b>
                    <span>
                      {labels[v.status]} · {l('Salle', 'القاعة', 'Room')}{' '}
                      <bdi>{v.room}</bdi>
                      {v.status === 'waiting' &&
                        !v.eligible &&
                        ' · ' +
                          l('Différé', 'لم يحن الدور', 'Not yet eligible')}
                      <small>
                        {formatLocalTime(v.start, 'Africa/Algiers')}{' '}
                        {v.arrival &&
                          ' · ' +
                            l('Arrivée', 'الوصول', 'Arrived') +
                            ' ' +
                            formatLocalTime(v.arrival, 'Africa/Algiers') +
                            ' (+' +
                            v.late +
                            ' min)'}
                      </small>
                    </span>
                    {v.status === 'waiting' && v.priority === 'requested' && (
                      <em>
                        {l(
                          'Priorité à examiner',
                          'طلب أولوية',
                          'Review requested',
                        )}
                      </em>
                    )}
                    {v.priority === 'approved' && (
                      <em>{l('Prioritaire', 'أولوية', 'Priority')}</em>
                    )}
                    {mine &&
                      buttons.map((a, i) => (
                        <button
                          type="button"
                          key={a}
                          disabled={a === 'recall' && d.duty !== 'available'}
                          className={i ? 'cf-btn-secondary' : 'cf-btn-primary'}
                          onClick={() => action(v, a)}
                        >
                          {labels[a]}
                        </button>
                      ))}
                  </div>
                );
              };
              return (
                <article key={d.id}>
                  <div className="qline">
                    <strong>{d.name}</strong>
                    <span>
                      <UsersRound size={16} />
                      {waiting.length} · {labels.waiting}
                    </span>
                    {mine ? (
                      <>
                        <select
                          aria-label={l(
                            'Disponibilité',
                            'الحالة',
                            'Availability',
                          )}
                          value={d.duty}
                          onChange={(e) =>
                            send('/queue/state', { state: e.target.value })
                          }
                        >
                          {[
                            'off',
                            'available',
                            'break',
                            'delayed',
                            'operating',
                          ].map((k) => (
                            <option key={k} value={k}>
                              {labels[k]}
                            </option>
                          ))}
                        </select>
                        <button
                          className="cf-btn-primary"
                          disabled={!up || !!current || d.duty !== 'available'}
                          onClick={() =>
                            up && send('/queue/next', { expected: up.id })
                          }
                        >
                          <Volume2 size={17} />
                          {l('Suivant', 'نداء التالي', 'Call next')}{' '}
                          {up && !current && <bdi>{up.number}</bdi>}
                        </button>
                      </>
                    ) : (
                      <strong>
                        {current?.status === 'consulting'
                          ? labels.consulting
                          : labels[d.duty]}
                      </strong>
                    )}
                  </div>
                  {current && <div className="onair">{row(current)}</div>}
                  {waiting.map(row)}
                  {visits.some((v) =>
                    ['confirmed', 'no_show'].includes(v.status),
                  ) && (
                    <details>
                      <summary>
                        {l(
                          'Rendez-vous et absences',
                          'المواعيد والغيابات',
                          'Appointments and absences',
                        )}
                      </summary>
                      {visits
                        .filter((v) =>
                          ['confirmed', 'no_show'].includes(v.status),
                        )
                        .map(row)}
                    </details>
                  )}
                </article>
              );
            })}
          {roles.includes('clinic_admin') && (
            <details
              onToggle={(e) => {
                if (!e.currentTarget.open) setCode('');
              }}
            >
              <summary>
                <Monitor size={17} />
                {l('Écran de salle', 'شاشة الانتظار', 'Waiting room display')}
              </summary>
              <p>
                {l(
                  'Sur un écran séparé, ouvrez',
                  'على جهاز منفصل افتح',
                  'On a separate device open',
                )}{' '}
                <a href={'/tv/' + locale} target="_blank" rel="noreferrer">
                  /tv/{locale}
                </a>{' '}
                ·{' '}
                {l(
                  'Le nouveau code remplace le précédent.',
                  'الرمز الجديد يلغي السابق.',
                  'New codes replace the previous one.',
                )}
              </p>
              <button
                className="cf-btn-secondary"
                onClick={() => send('/display/pair', { revoke: false })}
              >
                {l(
                  'Code privé · 12 h',
                  'رمز خاص · 12 ساعة',
                  'Private code · 12h',
                )}
              </button>
              <button
                className="cf-btn-danger"
                onClick={() => send('/display/pair', { revoke: true })}
              >
                {l('Déconnecter', 'قطع الاتصال', 'Disconnect')}
              </button>
              {code && (
                <input
                  aria-label="TV"
                  readOnly
                  value={code}
                  dir="ltr"
                  className="cf-input"
                  onFocus={(e) => e.target.select()}
                />
              )}
            </details>
          )}
        </fieldset>
      )}
    </section>
  );
}
export function MyQueue({
  locale,
  visit,
  refresh,
}: {
  locale: Locale;
  visit: string;
  refresh: () => void;
}) {
  const { session } = useAuth(),
    l = words(locale),
    path = '/me/queue/' + visit;
  const [v, update] = useState(0),
    [failed, fail] = useState(false);
  const { data, lost } = useLive<{
    status: string;
    priority: string;
    ahead: number | null;
  }>(path, v);
  useEffect(() => {
    if (data && data.status !== 'waiting') refresh();
  }, [data, refresh]);
  if (lost)
    return <p>{l('Reconnexion…', 'إعادة الاتصال…', 'Reconnecting…')}</p>;
  if (!data || data.status !== 'waiting') return null;
  return (
    <div className="personal">
      {data.ahead !== null && (
        <strong>
          {l('Devant vous', 'قبلك في الانتظار', 'Ahead of you')} · {data.ahead}
        </strong>
      )}
      {data.priority === 'normal' ? (
        <button
          className="cf-btn-secondary"
          onClick={async () => {
            try {
              await apiFetch(path + '/request', {
                method: 'POST',
                csrfToken: session?.csrfToken,
                body: '{}',
              });
              fail(false);
            } catch {
              fail(true);
            }
            update((x) => x + 1);
          }}
        >
          {l(
            'Demander une évaluation de priorité',
            'طلب مراجعة الأولوية',
            'Request priority review',
          )}
        </button>
      ) : (
        <span>
          {data.priority === 'requested'
            ? l('En examen', 'قيد المراجعة', 'Under review')
            : data.priority === 'approved'
              ? l('Priorité accordée', 'تمت الموافقة', 'Approved')
              : l('Priorité refusée', 'رُفض الطلب', 'Declined')}
        </span>
      )}
      {failed && (
        <p role="alert">{l('Échec', 'تعذّر الطلب', 'Request failed')}</p>
      )}
    </div>
  );
}
