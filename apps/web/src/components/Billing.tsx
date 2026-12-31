'use client';
import {
  useEffect,
  useState,
  useRef,
  type FormEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Banknote,
  Printer,
  ReceiptText,
  RefreshCw,
  ChartColumn,
  ArrowUpRight,
  X,
} from 'lucide-react';
import type { Locale } from '@cliniflow/contracts';
import {
  apiFetch,
  ApiClientError,
  newIdempotencyKey,
  formatLocalTime,
  formatLocalDate,
} from '@/lib/api';
import { words } from './Tickets';
import { useAuth } from './AuthProvider';
type Visit = {
  id: string;
  patient: string;
  ticket: string;
  fee: number;
  start: string;
};
type Row = Omit<Visit, 'start'> & {
  number: string;
  total: number;
  paid: number;
  balance: number;
  issued: string;
  discount: number;
};
type Entry = {
  id: string;
  amount: number;
  method: string;
  date: string;
  reason: string | null;
};
type Bill = Row & {
  clinic: string;
  address: string;
  description: Record<Locale, string>;
  reason: string | null;
  entries: (Entry & { original: string | null })[];
};
type Daily = {
  day: string;
  clinic: string;
  count: number;
  gross: number;
  discounts: number;
  billed: number;
  received: number;
  reversed: number;
  net: number;
  outstanding: number;
  methods: { method: string; received: number; reversed: number }[];
  entries: (Entry & { actor: string; number: string; reversed: boolean })[];
};
type List = { day: string; visits: Visit[]; invoices: Row[] };
const zone = 'Africa/Algiers';
function cents(s: string) {
  // Native numeric controls enforce a step of 0.01. Preserve trailing zeros.
  return Math.round(Number(s.replace(',', '.')) * 100);
}
function Paper({
  children,
  close,
  locale,
  busy,
  invoice,
}: {
  children: ReactNode;
  close: () => void;
  locale: Locale;
  busy: boolean;
  invoice: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    l = words(locale);
  const [small, size] = useState(false);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return createPortal(
    <dialog
      className={'cashpaper' + (small ? ' roll' : '')}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      aria-label={l('Caisse', 'الصندوق', 'Cash desk')}
    >
      <div className="cashbar noprint">
        {invoice && (
          <select
            aria-label={l('Papier', 'الورق', 'Paper')}
            value={small ? '80' : 'A4'}
            onChange={(e) => size(e.target.value === '80')}
          >
            <option>A4</option>
            <option value="80">80 mm</option>
          </select>
        )}
        <button
          className="cf-btn-primary"
          disabled={busy}
          onClick={() => window.print()}
        >
          <Printer size={17} />
          {l('Imprimer', 'طباعة', 'Print')}
        </button>
        <button
          className="cf-btn-secondary"
          disabled={busy}
          onClick={close}
          aria-label={l('Fermer', 'إغلاق', 'Close')}
        >
          <X size={18} />
        </button>
      </div>
      <style>
        {small
          ? '@media print{@page{size:auto;margin:3mm}}'
          : '@media print{@page{size:A4;margin:14mm}}'}
      </style>
      {children}
    </dialog>,
    document.body,
  );
}
export function Billing({
  clinic,
  locale,
  admin,
}: {
  clinic: string;
  locale: Locale;
  admin: boolean;
}) {
  const l = words(locale),
    base = '/clinics/' + clinic + '/',
    { session } = useAuth();
  const [open, toggle] = useState(false),
    [version, reload] = useState(0),
    [list, set] = useState<List>(),
    [day, date] = useState(''),
    [filter, search] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [bill, view] = useState<Bill>(),
    [report, show] = useState<Daily>();
  const pending = useRef<{ signature: string; key: string } | null>(null);
  const money = (n: number) =>
    new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'fr-DZ', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n / 100) + (locale === 'ar' ? ' دج' : ' DZD');
  const stamp = (s: string) =>
    formatLocalDate(s, locale, zone) + ' · ' + formatLocalTime(s, zone);
  const method: Record<string, string> = {
    cash: l('Espèces', 'نقدًا', 'Cash'),
    card: l('Carte', 'بطاقة', 'Card'),
    transfer: l('Virement', 'تحويل', 'Transfer'),
  };
  const labels = {
    invoice: l('Facture', 'فاتورة', 'Invoice'),
    discount: l('Remise', 'خصم', 'Discount'),
    fee: l('Honoraires', 'السعر', 'Fee'),
    paid: l('Payé', 'المدفوع', 'Paid'),
    due: l('Reste à payer', 'المتبقي', 'Balance due'),
    total: l('Total net', 'الإجمالي بعد الخصم', 'Invoice total'),
    report: l('Rapport journalier', 'التقرير اليومي', 'Daily report'),
    received: l('Encaissements', 'المقبوضات', 'Received'),
    reversed: l('Contrepassations', 'الدفعات المعكوسة', 'Reversed'),
    net: l('Recettes nettes', 'صافي التحصيل', 'Net receipts'),
    reason: l('Motif', 'السبب', 'Reason'),
    activity: l('Mouvements', 'سجل الحركات', 'Activity'),
    issue: l('Émettre', 'إصدار', 'Issue'),
    empty: l('Aucun résultat', 'لا توجد نتائج', 'No results'),
  };
  const unavailable = l(
    'Actualisez et vérifiez le solde avant de réessayer.',
    'حدّث الصفحة وتحقق من الرصيد قبل إعادة المحاولة.',
    'Refresh and check the balance before retrying.',
  );
  const refresh = () => reload((v) => v + 1);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const load = () =>
      apiFetch<List>(base + 'billing' + (day ? '?day=' + day : ''))
        .then((d) => {
          if (live) set(d);
        })
        .catch(() => {
          if (live) {
            set(undefined);
            fail(unavailable);
          }
        });
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden && !document.querySelector('.cashpaper[open]'))
        void load();
    }, 15000);
    return () => {
      window.clearInterval(timer);
      live = false;
    };
  }, [open, day, version, base, unavailable]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiClientError && e.status === 409) {
        fail(
          l(
            'Solde ou facture modifié. Vérifiez les montants.',
            'تغيّر الرصيد أو الفاتورة. راجع المبالغ.',
            'Balance or invoice changed. Check the amounts.',
          ),
        );
        if (bill)
          try {
            view(await apiFetch<Bill>(base + 'invoices/' + bill.id));
          } catch {
            view(undefined);
          }
        refresh();
      } else fail(unavailable);
    } finally {
      wait(false);
    }
  }
  async function write(path: string, body: object) {
    const signature = JSON.stringify([path, body]);
    if (pending.current?.signature !== signature)
      pending.current = { signature, key: newIdempotencyKey() };
    const result = await apiFetch<Bill>(base + path, {
      method: 'POST',
      csrfToken: session?.csrfToken,
      idempotencyKey: pending.current.key,
      body: JSON.stringify(body),
    });
    pending.current = null;
    view(result);
    refresh();
  }
  function issue(e: FormEvent<HTMLFormElement>, visit: Visit) {
    e.preventDefault();
    const v = new FormData(e.currentTarget),
      discount = cents(String(v.get('discount') || 0));
    if (discount > visit.fee) return;
    const reason = discount
      ? prompt(labels.reason + ' (2–180)')?.trim()
      : undefined;
    if (discount && (!reason || reason.length < 2 || reason.length > 180)) {
      fail(labels.reason + ' (2–180)');
      return;
    }
    if (
      confirm(
        labels.issue +
          ' · ' +
          visit.ticket +
          ' · ' +
          money(visit.fee - discount) +
          ' ?',
      )
    )
      void run(() =>
        write('invoices', { appointmentId: visit.id, discount, reason }),
      );
  }
  function pay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!bill) return;
    const v = new FormData(e.currentTarget),
      amount = cents(String(v.get('amount'))),
      kind = String(v.get('method'));
    if (
      confirm(bill.number + ' · ' + method[kind] + ' · ' + money(amount) + ' ?')
    )
      void run(() =>
        write('invoices/' + bill.id + '/payments', {
          amount,
          method: kind,
          expectedBalance: bill.balance,
        }),
      );
  }
  const row = (title: string, value: number, strong = false) => (
    <div className={'cashline' + (strong ? ' money' : '')}>
      <span>{title}</span>
      <bdi>{money(value)}</bdi>
    </div>
  );
  const match = (v: Visit | Row) =>
    [v.ticket, v.patient, 'number' in v ? v.number : ''].some((s) =>
      s.toLowerCase().includes(filter.trim().toLowerCase()),
    );
  const visits = list?.visits.filter(match) ?? [],
    invoices = list?.invoices.filter(match) ?? [];
  const close = () => {
    fail('');
    view(undefined);
    show(undefined);
    refresh();
  };
  const warning = error && (
    <p className="noprint" role="alert">
      {error}
    </p>
  );
  const status = (r: Row) =>
    !r.balance
      ? l('Soldée', 'مسدّدة', 'Settled')
      : r.paid
        ? l('Partielle', 'جزئية', 'Partial')
        : l('À payer', 'غير مسدّدة', 'Unpaid');
  return (
    <details
      className="cashdesk"
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary>
        <ReceiptText size={21} />
        {l('Caisse et facturation', 'الفوترة والمدفوعات', 'Billing & payments')}
        <span>{open ? '−' : '+'}</span>
      </summary>
      {open && (
        <fieldset disabled={busy}>
          <div className="cashbar">
            <input
              type="search"
              placeholder={l(
                'Patient, ticket, facture',
                'المريض، التذكرة، الفاتورة',
                'Patient, ticket, invoice',
              )}
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
            <input
              aria-label={l('Jour', 'التاريخ', 'Day')}
              type="date"
              value={day || list?.day || ''}
              onChange={(e) => {
                set(undefined);
                date(e.target.value);
                fail('');
              }}
            />
            <button
              className="cf-btn-secondary"
              aria-label={l('Actualiser', 'تحديث', 'Refresh')}
              onClick={() => {
                fail('');
                refresh();
              }}
            >
              <RefreshCw size={16} />
            </button>
            {admin && (
              <button
                disabled={!list}
                className="cf-btn-primary"
                onClick={() =>
                  run(async () =>
                    show(
                      await apiFetch<Daily>(
                        base + 'reports/daily?day=' + list!.day,
                      ),
                    ),
                  )
                }
              >
                <ChartColumn size={16} />
                {labels.report}
              </button>
            )}
          </div>
          {!bill && !report && warning}
          {!list && !error && <p role="status">…</p>}
          {list && (
            <>
              <h3>
                {l(
                  'Consultations à facturer · toutes dates',
                  'زيارات مكتملة دون فاتورة · كل الأيام',
                  'Ready to invoice · all dates',
                )}{' '}
                ({visits.length})
              </h3>
              {visits.map((v) => (
                <form
                  key={v.id}
                  className="cashline"
                  onSubmit={(e) => issue(e, v)}
                >
                  <span>
                    <strong>{v.patient}</strong> · <bdi>{v.ticket}</bdi>
                    <small>{stamp(v.start)}</small>
                  </span>
                  <bdi>{money(v.fee)}</bdi>
                  {admin && (
                    <label>
                      {labels.discount} (DZD)
                      <input
                        type="number"
                        step=".01"
                        min="0"
                        max={v.fee / 100}
                        name="discount"
                        defaultValue="0"
                      />
                    </label>
                  )}
                  <button className="cf-btn-primary">{labels.issue}</button>
                </form>
              ))}
              <h3>
                {l(
                  'Factures du jour et soldes ouverts',
                  'فواتير اليوم المحدد وكل الأرصدة المفتوحة',
                  'Selected day and all outstanding invoices',
                )}
              </h3>
              {!invoices.length && <p>{labels.empty}</p>}
              {invoices.map((v) => (
                <button
                  key={v.id}
                  className="cashline invoiceRow"
                  onClick={() =>
                    run(async () =>
                      view(await apiFetch<Bill>(base + 'invoices/' + v.id)),
                    )
                  }
                >
                  <span>
                    <strong>{v.patient}</strong> · <bdi>{v.ticket}</bdi>
                    <small dir="ltr">{v.number}</small>
                  </span>
                  <em data-paid={!v.balance}>{status(v)}</em>
                  <span>
                    {v.balance ? labels.due : labels.paid} ·{' '}
                    <bdi>{money(v.balance || v.paid)}</bdi>
                  </span>
                  <ArrowUpRight size={18} />
                </button>
              ))}
            </>
          )}
        </fieldset>
      )}
      {bill && (
        <Paper invoice locale={locale} close={close} busy={busy}>
          <section className="receipt">
            <header>
              <b>CliniFlow</b>
              <strong>{bill.clinic}</strong>
              <small>{bill.address}</small>
            </header>
            <h2>
              {labels.invoice} · <bdi>{bill.number}</bdi>
            </h2>
            <p>
              {stamp(bill.issued)} · {status(bill)}
            </p>
            <p>
              <strong>{bill.patient}</strong> · <bdi>{bill.ticket}</bdi>
            </p>
            {row(bill.description[locale], bill.fee)}
            {row(labels.discount, -bill.discount)}
            {bill.reason && (
              <small>
                {labels.reason} · {bill.reason}
              </small>
            )}
            {row(labels.total, bill.total, true)}
            {row(labels.paid, bill.paid)}
            {row(labels.due, bill.balance, true)}
            {bill.entries.length > 0 && <h3>{labels.activity}</h3>}
            {bill.entries.map((e) => (
              <div className="cashline" key={e.id}>
                <span>
                  {method[e.method]} ·{' '}
                  {e.original ? labels.reversed : labels.received}
                  <small>
                    {stamp(e.date)} {e.reason}
                  </small>
                </span>
                <bdi>{money(e.original ? -e.amount : e.amount)}</bdi>
                {admin &&
                  !e.original &&
                  !bill.entries.some((r) => r.original === e.id) && (
                    <button
                      disabled={busy}
                      className="noprint cf-btn-danger"
                      onClick={() => {
                        const reason = prompt(
                          l(
                            'Contrepasser ce paiement. Motif',
                            'عكس كامل الدفعة. أدخل السبب',
                            'Reverse entire payment. Reason',
                          ) + ' (2–180)',
                        )?.trim();
                        if (!reason) return;
                        if (reason.length < 2 || reason.length > 180) {
                          fail(labels.reason + ' (2–180)');
                          return;
                        }
                        if (confirm('− ' + money(e.amount) + ' ?'))
                          void run(() =>
                            write('invoices/' + bill.id + '/reversals', {
                              paymentId: e.id,
                              reason,
                            }),
                          );
                      }}
                    >
                      {l('Contrepasser', 'عكس الدفعة', 'Reverse')}
                    </button>
                  )}
              </div>
            ))}
          </section>
          {warning}
          {bill.balance > 0 && (
            <form
              className="noprint cashbar"
              key={bill.entries.length}
              onSubmit={pay}
            >
              <label>
                {l('Montant', 'المبلغ', 'Amount')} (DZD)
                <input
                  required
                  name="amount"
                  type="number"
                  step=".01"
                  min=".01"
                  max={bill.balance / 100}
                  defaultValue={(bill.balance / 100).toFixed(2)}
                />
              </label>
              <label>
                {l('Mode', 'الطريقة', 'Method')}
                <select name="method">
                  {Object.entries(method).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <button className="cf-btn-primary" disabled={busy}>
                <Banknote size={17} />
                {l('Enregistrer', 'تسجيل الدفعة', 'Record payment')}
              </button>
            </form>
          )}
        </Paper>
      )}
      {report && (
        <Paper invoice={false} locale={locale} close={close} busy={busy}>
          <section className="receipt">
            <header>
              <b>CliniFlow</b>
              <strong>{report.clinic}</strong>
            </header>
            <h2>
              {labels.report} · <bdi>{report.day}</bdi>
            </h2>
            <div className="cashgrid">
              {[
                [labels.received, report.received],
                [labels.reversed, report.reversed],
                [labels.net, report.net],
              ].map(([label, n]) => (
                <div key={label}>
                  {label}
                  <strong>{money(Number(n))}</strong>
                </div>
              ))}
            </div>
            {row(labels.fee + ' (' + report.count + ')', report.gross)}
            {row(labels.discount, -report.discounts)}
            {row(
              l('Total facturé', 'إجمالي الفواتير', 'Billed'),
              report.billed,
              true,
            )}
            {row(
              l(
                'Créances cumulées à la clôture',
                'الديون المتبقية حتى نهاية اليوم',
                'Outstanding at day end',
              ),
              report.outstanding,
            )}
            <h3>
              {l(
                'Par mode de paiement',
                'حسب وسيلة الدفع',
                'By payment method',
              )}
            </h3>
            {report.methods.map((m) => (
              <div className="cashline" key={m.method}>
                <strong>{method[m.method]}</strong>
                <bdi>
                  {money(m.received)} − {money(m.reversed)} ={' '}
                  {money(m.received - m.reversed)}
                </bdi>
              </div>
            ))}
            <h3>
              {labels.activity} ({report.entries.length})
            </h3>
            {!report.entries.length && <p>{labels.empty}</p>}
            {report.entries.map((e) => (
              <div key={e.id} className="cashline">
                <span>
                  <bdi>{e.number}</bdi> · {method[e.method]}
                  <small>
                    {formatLocalTime(e.date, zone)} · {e.actor} {e.reason}
                  </small>
                </span>
                <bdi>{money(e.reversed ? -e.amount : e.amount)}</bdi>
              </div>
            ))}
          </section>
        </Paper>
      )}
    </details>
  );
}
