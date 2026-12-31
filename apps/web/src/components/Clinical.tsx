'use client';
import { useState, useRef, type FormEvent } from 'react';
import {
  BookOpenCheck,
  FolderLock,
  Printer,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import type { Locale } from '@cliniflow/contracts';
import {
  apiFetch,
  formatLocalDate,
  formatLocalTime,
  ApiClientError,
} from '@/lib/api';
import { useAuth } from './AuthProvider';
import { words } from './Tickets';
type Kind = 'note' | 'prescription' | 'summary';
type Visit = {
  id: string;
  ticket: string;
  patient: string;
  file: string;
  start: string;
  specialty: string;
};
type Doc = {
  id: string;
  kind: Kind;
  version: number;
  date: string;
  author: string;
  clinic: string;
};
type FileView = Doc & { patient: string; content: Record<string, string> };
type Revision = Omit<Doc, 'clinic'> & {
  content: Record<string, string>;
  visit: string;
  ticket: string;
  document: string | null;
  withdrawn: string | null;
  reason: string | null;
  template: string;
};
type Chart = {
  visit: Visit;
  history: Revision[];
  resources: { id: string; role: string; label: string }[];
  cases: {
    id: string;
    plan: string;
    start: string;
    finish: string;
    reserved: string;
    until: string;
    team: Record<string, string>;
    cancelled: string | null;
    reason: string | null;
  }[];
};
function copy(locale: Locale) {
  const l = words(locale);
  const fields: Record<string, string> = {
    note: l('Note privée', 'ملاحظة خاصة', 'Private note'),
    summary: l('Compte rendu', 'ملخص الزيارة', 'Visit summary'),
    prescription: l('Ordonnance', 'وصفة طبية', 'Prescription'),
    history: l('Antécédents', 'التاريخ المرضي', 'History'),
    observations: l('Observations', 'الملاحظات', 'Observations'),
    assessment: l('Évaluation', 'التقييم', 'Assessment'),
    plan: l('Plan', 'الخطة', 'Plan'),
    specialty: l('Détails spécialisés', 'تفاصيل التخصص', 'Specialty details'),
    medication: l(
      'Médicament et forme',
      'الدواء والشكل',
      'Medication and form',
    ),
    instructions: l(
      'Posologie et consignes',
      'الجرعة وتعليمات الاستخدام',
      'Dose and instructions',
    ),
    duration: l('Durée', 'المدة', 'Duration'),
    theatre: l('Bloc', 'غرفة العمليات', 'Operating room'),
    anesthesia: l('Anesthésie', 'فريق التخدير', 'Anesthesia team'),
    equipment: l('Matériel', 'المعدات', 'Equipment'),
    surgeon: l('Chirurgien', 'الجرّاح', 'Surgeon'),
    minutes: l('Intervention', 'العملية', 'Procedure'),
    preparation: l('Préparation', 'التحضير', 'Preparation'),
    cleanup: l('Nettoyage', 'التنظيف', 'Cleanup'),
  };
  const stamp = (v: string) =>
    formatLocalDate(v, locale, 'Africa/Algiers') +
    ' · ' +
    formatLocalTime(v, 'Africa/Algiers');
  const demo = l(
    'Simulation uniquement · sans valeur médicale',
    'نسخة تجريبية فقط · غير صالحة للاستخدام الطبي',
    'Simulation only · not valid for medical use',
  );
  const empty = l('Aucun élément', 'لا توجد عناصر', 'Nothing here yet');
  const failed = l(
    'Accès ou connexion impossible. Actualisez.',
    'تعذّر الوصول. أعد التحديث.',
    'Unable to access. Refresh and retry.',
  );
  const content = (body: Record<string, string>) => (
    <dl>
      {Object.entries(body)
        .filter(([k]) => k !== 'kind')
        .map(([key, value]) => (
          <div key={key}>
            <dt>{fields[key]}</dt>
            <dd dir="auto">{value}</dd>
          </div>
        ))}
    </dl>
  );
  return { l, fields, stamp, demo, empty, failed, content };
}
export function Documents({ locale }: { locale: Locale }) {
  const { l, fields, stamp, demo, empty, failed, content } = copy(locale);
  const [docs, set] = useState<Doc[]>(),
    [doc, view] = useState<FileView>(),
    [error, fail] = useState(false),
    [busy, wait] = useState(false);
  const seq = useRef(0);
  async function load(id?: string) {
    const token = ++seq.current;
    view(undefined);
    fail(false);
    wait(true);
    try {
      if (id) {
        const file = await apiFetch<FileView>('/me/documents/' + id);
        if (token === seq.current) view(file);
      } else {
        const result = await apiFetch<Doc[]>('/me/documents');
        if (token === seq.current) set(result);
      }
    } catch {
      if (token === seq.current) {
        set(undefined);
        fail(true);
      }
    } finally {
      if (token === seq.current) wait(false);
    }
  }
  return (
    <details
      className="chart"
      onToggle={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.currentTarget.open) void load();
        else {
          seq.current++;
          view(undefined);
          set(undefined);
        }
      }}
    >
      <summary>
        <BookOpenCheck size={21} />
        {l('Mes documents', 'مستنداتي الطبية', 'My documents')}
      </summary>
      <div className="chartBody">
        <button
          className="cf-btn-secondary"
          disabled={busy}
          onClick={() => load()}
        >
          <RefreshCw size={15} />
          {l('Actualiser', 'تحديث', 'Refresh')}
        </button>
        {error && <p role="alert">{failed}</p>}
        {busy && <p>…</p>}
        {docs?.length === 0 && <p>{empty}</p>}
        {docs?.map((d) => (
          <button
            className="chartItem"
            key={d.id}
            disabled={busy}
            onClick={() => load(d.id)}
          >
            <b>
              {fields[d.kind]} · v{d.version}
            </b>
            <span>
              {d.author} · {d.clinic}
            </span>
            <bdi>{stamp(d.date)}</bdi>
          </button>
        ))}
        {doc && (
          <section className="medicalSheet">
            <strong>CliniFlow · {doc.clinic}</strong>
            <h2>
              {fields[doc.kind]} · v{doc.version}
            </h2>
            <p>{demo}</p>
            <b>{doc.patient}</b>
            <p>
              {doc.author} · {stamp(doc.date)}
            </p>
            {content(doc.content)}
            <button className="cf-btn-primary" onClick={() => window.print()}>
              <Printer size={16} />
              {l('Imprimer', 'طباعة', 'Print')}
            </button>
          </section>
        )}
      </div>
    </details>
  );
}
export function Clinical({
  clinic,
  locale,
}: {
  clinic: string;
  locale: Locale;
}) {
  const { session } = useAuth(),
    base = '/clinics/' + clinic + '/';
  const { l, fields, stamp, demo, empty, failed, content } = copy(locale);
  const [list, set] = useState<Visit[]>(),
    [chart, view] = useState<Chart>(),
    [tab, choose] = useState<Kind | 'surgery' | 'versions'>('versions'),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [filter, search] = useState('');
  const dirty = useRef(false),
    seq = useRef(0);
  const reason = l('Motif', 'السبب', 'Reason');
  const discard = () =>
    !dirty.current ||
    confirm(
      l(
        'Abandonner les modifications ?',
        'تجاهل التعديلات غير المحفوظة؟',
        'Discard unsaved changes?',
      ),
    );
  const post = (path: string, body: object) =>
    apiFetch(base + path, {
      method: 'POST',
      csrfToken: session?.csrfToken,
      body: JSON.stringify(body),
    });
  async function load(id?: string, write?: () => Promise<unknown>) {
    if (!write && !discard()) return;
    const token = ++seq.current;
    wait(true);
    fail('');
    try {
      if (write) await write();
      if (token !== seq.current) return;
      dirty.current = false;
      if (id) {
        const data = await apiFetch<Chart>(base + 'encounters/' + id);
        if (token === seq.current) {
          view(data);
          choose('versions');
        }
      } else {
        view(undefined);
        set(undefined);
        const data = await apiFetch<Visit[]>(base + 'encounters');
        if (token === seq.current) set(data);
      }
    } catch (e) {
      if (token !== seq.current) return;
      if (e instanceof ApiClientError && [401, 403, 404].includes(e.status)) {
        view(undefined);
        set(undefined);
        dirty.current = false;
      }
      fail(
        e instanceof ApiClientError && e.status === 409
          ? l(
              'Conflit de version ou de ressources. Vérifiez la fiche ou changez de créneau.',
              'تعارض في الإصدار أو الحجز. راجع الملف أو غيّر الوقت.',
              'Version or resource conflict. Review the record or choose another time.',
            )
          : failed,
      );
    } finally {
      if (token === seq.current) wait(false);
    }
  }
  const v = chart?.visit,
    latest = chart?.history.find((h) => h.visit === v?.id && h.kind === tab);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!v) return;
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    if (tab === 'surgery') {
      if (
        !confirm(
          l(
            'Réserver toutes les ressources ?',
            'تأكيد حجز جميع الموارد؟',
            'Reserve all resources?',
          ),
        )
      )
        return;
      void load(v.id, () =>
        post('surgeries', {
          visit: v.id,
          ...data,
          start: data.start + ':00+01:00',
          minutes: Number(data.minutes),
          preparation: Number(data.preparation),
          cleanup: Number(data.cleanup),
        }),
      );
    } else {
      const { reason, ...draft } = data;
      if (!draft.specialty) delete draft.specialty;
      void load(v.id, () =>
        post('encounters', {
          visit: v.id,
          draft: { kind: tab, ...draft },
          previous: latest?.version ?? 0,
          reason,
        }),
      );
    }
  }
  const tabs = {
    versions: l('Historique', 'السجل', 'History'),
    note: fields.note,
    summary: fields.summary,
    prescription: fields.prescription,
    surgery: l('Chirurgie', 'الجراحة', 'Surgery'),
  };
  const spec =
    v?.specialty === 'dentistry'
      ? l('Zone dentaire', 'منطقة الأسنان', 'Dental region')
      : v?.specialty === 'cardiology'
        ? l('Observations cardiaques', 'ملاحظات القلب', 'Cardiac observations')
        : fields.specialty;
  return (
    <details
      className="chart"
      onToggle={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.currentTarget.open) {
          if (!dirty.current) void load();
        } else if (discard()) {
          seq.current++;
          dirty.current = false;
          set(undefined);
          view(undefined);
          search('');
        } else e.currentTarget.open = true;
      }}
    >
      <summary>
        <FolderLock size={20} />
        {l('Dossiers médicaux', 'الملفات الطبية', 'Medical records')}
      </summary>
      <fieldset disabled={busy} className="chartBody">
        <small>{demo}</small>
        <div className="chartHead">
          <button className="cf-btn-secondary" onClick={() => load()}>
            {v ? <ArrowLeft size={16} /> : <RefreshCw size={16} />}
            {v
              ? l('Dossiers', 'الملفات', 'Records')
              : l('Actualiser', 'تحديث', 'Refresh')}
          </button>
          {v ? (
            <div>
              <strong>
                {v.patient} · {v.file}
              </strong>
              <p>
                {v.ticket} · {stamp(v.start)} · {v.specialty}
              </p>
            </div>
          ) : (
            <input
              type="search"
              value={filter}
              placeholder={l(
                'Patient ou dossier',
                'المريض أو رقم الملف',
                'Patient or record',
              )}
              onChange={(e) => search(e.target.value)}
            />
          )}
        </div>
        {busy && <p role="status">…</p>}
        {error && <p role="alert">{error}</p>}
        {!v && list?.length === 0 && <p>{empty}</p>}
        {!v &&
          list
            ?.filter((x) =>
              [x.file, x.patient, x.ticket]
                .join(' ')
                .toLowerCase()
                .includes(filter.toLowerCase()),
            )
            .map((x) => (
              <button
                key={x.id}
                className="chartItem"
                onClick={() => load(x.id)}
              >
                <b>{x.patient}</b>
                <span>
                  {x.file} · {x.ticket}
                </span>
                <bdi>{stamp(x.start)}</bdi>
              </button>
            ))}
        {chart && v && (
          <>
            <nav>
              {Object.entries(tabs).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={tab === k}
                  onClick={() => {
                    if (k !== tab && discard()) {
                      dirty.current = false;
                      choose(k as typeof tab);
                      fail('');
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </nav>
            {tab === 'versions' ? (
              <>
                {!chart.history.length && !chart.cases.length && <p>{empty}</p>}
                {chart.history.map((h) => {
                  const current =
                    h.visit === v.id &&
                    chart.history.find(
                      (x) => x.kind === h.kind && x.visit === v.id,
                    )?.id === h.id;
                  return (
                    <details key={h.id} className="revision">
                      <summary>
                        {fields[h.kind]} · {h.ticket} · v{h.version} ·{' '}
                        {stamp(h.date)}{' '}
                        {h.withdrawn
                          ? l('Retiré', 'مسحوب', 'Withdrawn')
                          : h.document
                            ? l('Publié', 'منشور', 'Released')
                            : h.kind !== 'note'
                              ? l('Brouillon', 'مسودة', 'Draft')
                              : ''}
                      </summary>
                      <small>
                        {h.author} · {h.template}
                      </small>
                      {content(h.content)}
                      {h.reason && (
                        <p>
                          {reason} · {h.reason}
                        </p>
                      )}
                      {current && h.kind !== 'note' && !h.document && (
                        <button
                          className="cf-btn-primary"
                          onClick={() => {
                            if (
                              confirm(
                                l(
                                  'Après vérification, partager cette version avec le patient ?',
                                  'هل راجعت هذا الإصدار وتريد مشاركته مع المريض؟',
                                  'Reviewed this version and ready to share with the patient?',
                                ),
                              )
                            )
                              void load(v.id, () =>
                                post('encounters/' + v.id + '/release', {
                                  versionId: h.id,
                                  reviewed: true,
                                }),
                              );
                          }}
                        >
                          {l(
                            'Publier après vérification',
                            'نشر بعد المراجعة',
                            'Release after review',
                          )}
                        </button>
                      )}
                      {h.visit === v.id && h.document && !h.withdrawn && (
                        <button
                          className="cf-btn-danger"
                          onClick={() =>
                            confirm(
                              l(
                                'Retirer du portail ?',
                                'سحب المستند من حساب المريض؟',
                                'Withdraw from the portal?',
                              ),
                            ) &&
                            load(v.id, () =>
                              post('encounters/' + v.id + '/withdraw', {
                                document: h.document,
                              }),
                            )
                          }
                        >
                          {l('Retirer', 'سحب', 'Withdraw')}
                        </button>
                      )}
                    </details>
                  );
                })}
                {chart.cases.map((s) => (
                  <article className="revision" key={s.id}>
                    <b>
                      {tabs.surgery} · {stamp(s.start)} – {stamp(s.finish)}
                    </b>
                    <p>{s.plan}</p>
                    <p>
                      {l('Bloc réservé', 'مدة الحجز', 'Reserved')} ·{' '}
                      {stamp(s.reserved)} – {stamp(s.until)}
                    </p>
                    <p>
                      {Object.entries(s.team)
                        .map(([k, t]) => fields[k] + ' ' + t)
                        .join(' · ')}
                    </p>
                    {s.cancelled ? (
                      <p>
                        {l('Annulée', 'ملغاة', 'Cancelled')} · {s.reason}
                      </p>
                    ) : (
                      <button
                        className="cf-btn-danger"
                        onClick={() => {
                          const note = prompt(reason + ' (2–300)')?.trim();
                          if (note && note.length >= 2)
                            void load(v.id, () =>
                              post('surgeries/' + s.id + '/cancel', {
                                reason: note,
                              }),
                            );
                        }}
                      >
                        {l(
                          'Annuler la réservation',
                          'إلغاء الحجز',
                          'Cancel reservation',
                        )}
                      </button>
                    )}
                  </article>
                ))}
              </>
            ) : tab === 'surgery' ? (
              chart.resources.some((r) => r.role === 'surgeon') ? (
                <form
                  key="or"
                  onSubmit={submit}
                  onChange={() => (dirty.current = true)}
                >
                  <label>
                    {l(
                      'Intervention prévue',
                      'العملية المخططة',
                      'Planned procedure',
                    )}
                    <textarea required maxLength={5000} name="plan" />
                  </label>
                  <label>
                    {l('Début', 'البداية', 'Start')} · Africa/Algiers
                    <input name="start" type="datetime-local" required />
                  </label>
                  <div className="chartGrid">
                    {['preparation', 'minutes', 'cleanup'].map((k) => (
                      <label key={k}>
                        {fields[k]} (min)
                        <input
                          type="number"
                          name={k}
                          required
                          min={k === 'minutes' ? 1 : 0}
                          max={k === 'minutes' ? 1440 : 480}
                        />
                      </label>
                    ))}
                    {['theatre', 'anesthesia', 'equipment'].map((k) => (
                      <label key={k}>
                        {fields[k]}
                        <select required name={k}>
                          {chart.resources
                            .filter((r) => r.role === k)
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.label}
                              </option>
                            ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <button className="cf-btn-primary">
                    {l('Réserver le bloc', 'حجز العملية', 'Schedule surgery')}
                  </button>
                </form>
              ) : (
                <p>
                  {l(
                    'Aucune habilitation opératoire',
                    'لا توجد صلاحية جراحة',
                    'No surgical privileges',
                  )}
                </p>
              )
            ) : (
              <form
                key={tab}
                onSubmit={submit}
                onChange={() => (dirty.current = true)}
              >
                <p>
                  {tab === 'note'
                    ? l(
                        'Privé · jamais publié',
                        'خاص · لا يُنشر',
                        'Private · never released',
                      )
                    : l(
                        'Brouillon privé avant vérification',
                        'مسودة خاصة حتى المراجعة',
                        'Private draft until reviewed',
                      )}
                </p>
                {(tab === 'note'
                  ? [
                      'history',
                      'observations',
                      'assessment',
                      'plan',
                      'specialty',
                    ]
                  : tab === 'prescription'
                    ? ['medication', 'instructions', 'duration']
                    : ['summary']
                ).map((k) => (
                  <label key={k}>
                    {k === 'specialty' ? spec : fields[k]}
                    <textarea
                      name={k}
                      dir="auto"
                      defaultValue={latest?.content[k]}
                      maxLength={5000}
                      required={k !== 'specialty'}
                    />
                  </label>
                ))}
                {latest && (
                  <label>
                    {reason}
                    <input
                      name="reason"
                      required
                      minLength={2}
                      maxLength={300}
                    />
                  </label>
                )}
                <button className="cf-btn-primary">
                  {l('Enregistrer', 'حفظ', 'Save')} · v
                  {(latest?.version ?? 0) + 1}
                </button>
              </form>
            )}
          </>
        )}
      </fieldset>
    </details>
  );
}
