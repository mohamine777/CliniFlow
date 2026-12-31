'use client';
import { Personal, Move } from './Market';
import { Documents } from './Clinical';
import { MyQueue } from './Queue';
import { Ticket } from './Tickets';

import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import Link from 'next/link';
import {
  formatDzd,
  t,
  type BookingResponse,
  type Locale,
} from '@cliniflow/contracts';
import {
  apiFetch,
  ApiClientError,
  formatLocalDate,
  formatLocalTime,
  newIdempotencyKey,
} from '@/lib/api';
import { useAuth } from './AuthProvider';

export function VisitsClient({ locale }: { locale: Locale }) {
  const { session, loading: authLoading, offline } = useAuth();
  const [items, setItems] = useState<BookingResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  const loadVisits = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ items: BookingResponse[] }>('/me/bookings');
      setItems(data.items);
    } catch {
      setError(t(locale, 'errorNetwork'));
    } finally {
      setLoading(false);
    }
  }, [session, locale]);

  useEffect(() => {
    if (session) {
      void loadVisits();
    }
  }, [session, loadVisits]);

  useEffect(() => {
    if (!session) return;
    let live = true;
    const timer = setInterval(async () => {
      try {
        const result = await apiFetch<{ items: BookingResponse[] }>(
          '/me/bookings',
        );
        if (live) setItems(result.items);
      } catch {
        /* keep the last visit list */
      }
    }, 6000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [session]);
  async function onCancel(booking: BookingResponse) {
    if (!session || offline || cancelingId) return;
    if (!window.confirm(t(locale, 'cancelConfirm'))) return;
    setCancelingId(booking.id);
    setError(null);
    try {
      await apiFetch<BookingResponse>(`/me/bookings/${booking.id}/cancel`, {
        method: 'POST',
        csrfToken: session.csrfToken,
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({ revision: booking.revision }),
      });
      await loadVisits();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(t(locale, 'errorGeneric'));
      } else {
        setError(t(locale, 'errorNetwork'));
      }
    } finally {
      setCancelingId(null);
    }
  }

  function statusLabel(status: string): string {
    switch (status) {
      case 'confirmed':
        return t(locale, 'statusConfirmed');
      case 'canceled':
        return t(locale, 'statusCanceled');
      case 'waiting':
        return t(locale, 'statusWaiting');
      case 'called':
        return t(locale, 'statusCalled');
      case 'consulting':
        return t(locale, 'statusConsulting');
      case 'completed':
        return t(locale, 'statusCompleted');
      case 'no_show':
        return t(locale, 'statusNoShow');
      case 'moved':
        return t(locale, 'statusMoved');
      default:
        return status;
    }
  }

  if (authLoading) {
    return (
      <div className="cf-card p-8 text-center text-[var(--cf-muted)]">
        {t(locale, 'loading')}
      </div>
    );
  }

  if (!session) {
    return (
      <div className="cf-card gate p-8 text-center space-y-4">
        <div className="glyph">
          <CalendarDays aria-hidden />
        </div>
        <h1 className="text-2xl font-bold">{t(locale, 'visitsTitle')}</h1>
        <p className="text-[var(--cf-muted)]">{t(locale, 'signInToBook')}</p>
        <Link
          href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/visits`)}`}
          className="cf-btn-primary"
        >
          {t(locale, 'navLogin')}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Personal locale={locale} refresh={loadVisits} />
      <Documents locale={locale} />
      <div className="page-title patient-heading">
        <div className="glyph">
          <CalendarDays aria-hidden />
        </div>
        <div>
          <h1 className="text-2xl font-bold">{t(locale, 'visitsTitle')}</h1>
          <p className="text-[var(--cf-muted)]">
            {t(locale, 'visitsSubtitle')}
          </p>
        </div>
        {items.length > 0 && (
          <Link href={`/${locale}`} className="cf-btn-primary">
            <Plus size={17} aria-hidden />
            {
              {
                fr: 'Nouveau rendez-vous',
                ar: 'موعد جديد',
                en: 'New appointment',
              }[locale]
            }
          </Link>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="cf-card p-4 border-[var(--cf-danger)] bg-[var(--cf-danger-soft)] text-[var(--cf-danger)]"
        >
          {error}
        </div>
      )}

      {loading && (
        <div className="cf-card p-8 text-center text-[var(--cf-muted)]">
          {t(locale, 'loading')}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="cf-card p-8 text-center space-y-3">
          <h2 className="text-lg font-bold">{t(locale, 'visitsEmptyTitle')}</h2>
          <p className="text-[var(--cf-muted)]">
            {t(locale, 'visitsEmptyBody')}
          </p>
          <Link href={`/${locale}`} className="cf-btn-primary">
            {t(locale, 'navDirectory')}
          </Link>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <ul className="visit-grid">
          {[...items]
            .sort(
              (a, b) =>
                Number(b.status === 'confirmed') -
                Number(a.status === 'confirmed'),
            )
            .map((b) => (
              <li key={b.id} data-status={b.status} className="cf-card visit">
                <div className="visit-body">
                  <div className="stub px-4 py-3 rounded-xl bg-[var(--cf-action-soft)] text-[var(--cf-action)] text-center shrink-0">
                    <div className="text-[11px] font-semibold">
                      {t(locale, 'ticketLabel')}
                    </div>
                    <div className="text-2xl font-extrabold">
                      <bdi>{b.ticketNumber}</bdi>
                    </div>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                          b.status === 'confirmed'
                            ? 'bg-[var(--cf-action-soft)] text-[var(--cf-action)]'
                            : b.status === 'canceled'
                              ? 'bg-[var(--cf-danger-soft)] text-[var(--cf-danger)]'
                              : 'bg-[var(--cf-canvas)] text-[var(--cf-muted)]'
                        }`}
                      >
                        {statusLabel(b.status)}
                      </span>
                      <span className="text-sm font-semibold text-[var(--cf-muted)]">
                        {t(locale, 'roomLabel')} <bdi>{b.room}</bdi>
                      </span>
                    </div>

                    <h2 className="text-lg font-bold">
                      <bdi>{b.doctorName}</bdi>
                    </h2>
                    <p className="text-sm font-medium">
                      <bdi>{b.clinicName}</bdi>
                    </p>
                    <p className="text-sm text-[var(--cf-muted)]">
                      <bdi>
                        {formatLocalDate(b.start, locale, b.timeZone)} ·{' '}
                        {formatLocalTime(b.start, b.timeZone)}
                      </bdi>{' '}
                      · <bdi>{formatDzd(b.feeCentimes, locale)}</bdi>
                    </p>
                    <div className="text-xs text-[var(--cf-muted)]">
                      {b.status === 'waiting' && (
                        <MyQueue
                          locale={locale}
                          visit={b.id}
                          refresh={loadVisits}
                        />
                      )}
                      {b.status === 'confirmed' &&
                        t(locale, 'checkinInstructions')}
                    </div>
                  </div>
                </div>

                {b.status === 'confirmed' && (
                  <div className="shrink-0">
                    <Ticket appointmentId={b.id} locale={locale} />
                    <Move locale={locale} visit={b} refresh={loadVisits} />
                    <button
                      type="button"
                      disabled={cancelingId === b.id || offline}
                      onClick={() => void onCancel(b)}
                      className="cf-btn-danger"
                    >
                      {cancelingId === b.id
                        ? t(locale, 'canceling')
                        : t(locale, 'cancelVisit')}
                    </button>
                  </div>
                )}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
