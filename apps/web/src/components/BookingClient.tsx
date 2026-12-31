'use client';
import { Ticket } from './Tickets';

import { useRef, useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, Clock3, Sun, Sunset } from 'lucide-react';
import { Avatar } from './Avatar';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  formatDzd,
  t,
  type BookingResponse,
  type DirectoryItem,
  type Locale,
  type PublicSlot,
} from '@cliniflow/contracts';
import {
  apiFetch,
  ApiClientError,
  formatLocalDate,
  formatLocalTime,
  getLocalHour,
  newIdempotencyKey,
} from '@/lib/api';
import { useAuth } from './AuthProvider';

interface SlotsPayload {
  affiliation: DirectoryItem;
  availableDates: string[];
  slots: PublicSlot[];
}

export function BookingClient({
  locale,
  affiliationId,
}: {
  locale: Locale;
  affiliationId: string;
}) {
  const searchParams = useSearchParams();
  const backParams = new URLSearchParams();
  for (const key of ['wilaya', 'specialty', 'date', 'search']) {
    const value = searchParams.get(key);
    if (value) backParams.set(key, value);
  }
  const backHref =
    '/' + locale + (backParams.size ? '?' + backParams.toString() : '');
  const initialDate = searchParams.get('date') ?? '';
  const { session, offline } = useAuth();

  const [payload, setPayload] = useState<SlotsPayload | null>(null);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [selectedSlot, setSelectedSlot] = useState<PublicSlot | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<BookingResponse | null>(null);
  const [pendingKey, setPendingKey] = useState<string>(() =>
    newIdempotencyKey(),
  );

  const request = useRef(0);
  const loadSlots = useCallback(
    async (dateParam: string) => {
      const version = ++request.current;
      setLoading(true);
      setLoadError(null);
      try {
        const qs = dateParam ? `?date=${encodeURIComponent(dateParam)}` : '';
        const data = await apiFetch<SlotsPayload>(
          `/affiliations/${affiliationId}/slots${qs}`,
        );
        if (request.current !== version) return;
        setPayload(data);
        setSelectedSlot(null);
      } catch (err) {
        if (request.current !== version) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setLoadError(t(locale, 'errorNotFound'));
        } else {
          setLoadError(t(locale, 'errorNetwork'));
        }
      } finally {
        if (request.current === version) setLoading(false);
      }
    },
    [affiliationId, locale],
  );

  useEffect(() => {
    void loadSlots(selectedDate);
  }, [loadSlots, selectedDate]);

  async function onConfirmBooking() {
    if (!selectedSlot || !session || offline || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const booking = await apiFetch<BookingResponse>('/me/bookings', {
        method: 'POST',
        csrfToken: session.csrfToken,
        idempotencyKey: pendingKey,
        body: JSON.stringify({
          slotId: selectedSlot.slotId,
          serviceId: selectedSlot.serviceId,
        }),
      });
      setConfirmed(booking);
      setPendingKey(newIdempotencyKey());
      void loadSlots(selectedDate);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'SLOT_TAKEN' || err.code === 'SLOT_UNAVAILABLE') {
          setSubmitError(t(locale, 'taken'));
          setPendingKey(newIdempotencyKey());
          void loadSlots(selectedDate);
        } else if (err.code === 'SHIFT_FULL') {
          setSubmitError(t(locale, 'errorShiftFull'));
        } else if (err.code === 'DUPLICATE_SHIFT_BOOKING') {
          setSubmitError(t(locale, 'errorDuplicateBooking'));
        } else if (err.code === 'PRACTITIONER_CONFLICT') {
          setSubmitError(t(locale, 'errorPractitionerConflict'));
        } else if (err.status === 401) {
          setSubmitError(t(locale, 'errorSessionExpired'));
        } else {
          setSubmitError(t(locale, 'errorGeneric'));
        }
      } else {
        setSubmitError(t(locale, 'errorNetwork'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !payload) {
    return (
      <div className="cf-card p-8 text-center text-[var(--cf-muted)]">
        {t(locale, 'loading')}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <Link href={backHref} className="cf-btn-secondary">
          <ArrowLeft size={16} aria-hidden className="forward" />
          {t(locale, 'backToDirectory')}
        </Link>
        <div
          role="alert"
          className="cf-card p-6 border-[var(--cf-danger)] bg-[var(--cf-danger-soft)] text-[var(--cf-danger)]"
        >
          {loadError}
        </div>
      </div>
    );
  }

  if (!payload) return null;

  const { affiliation, slots, availableDates } = payload;
  const visibleDay = selectedDate || slots[0]?.localDate;
  const visibleSlots = slots.filter((slot) => slot.localDate === visibleDay);
  const morningSlots = visibleSlots.filter(
    (s) => getLocalHour(s.startsAt, s.timeZone) < 12,
  );
  const afternoonSlots = visibleSlots.filter(
    (s) => getLocalHour(s.startsAt, s.timeZone) >= 12,
  );

  const specLabel =
    locale === 'ar'
      ? affiliation.specialtyLabels.ar
      : locale === 'fr'
        ? affiliation.specialtyLabels.fr
        : affiliation.specialtyLabels.en;

  if (confirmed) {
    return (
      <div className="receipt max-w-xl mx-auto cf-card p-6 space-y-5 text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[var(--cf-action-soft)] text-[var(--cf-action)] text-2xl font-bold mx-auto">
          ✓
        </div>
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[var(--cf-text)]">
            {t(locale, 'bookingConfirmedTitle')}
          </h1>
          <p className="text-[var(--cf-muted)]">
            {t(locale, 'bookingConfirmedBody')}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[var(--cf-canvas)] border border-[var(--cf-border)] space-y-2">
          <div className="text-xs font-semibold text-[var(--cf-muted)]">
            {t(locale, 'ticketLabel')}
          </div>
          <div className="text-4xl font-extrabold text-[var(--cf-action)] tracking-wide">
            <bdi>{confirmed.ticketNumber}</bdi>
          </div>
          <Ticket appointmentId={confirmed.id} locale={locale} />
          <div className="text-sm font-semibold">
            <bdi>{confirmed.clinicName}</bdi> ·{' '}
            <bdi>{confirmed.doctorName}</bdi>
          </div>
          <div className="text-sm text-[var(--cf-muted)]">
            <bdi>
              {formatLocalDate(confirmed.start, locale, confirmed.timeZone)} ·{' '}
              {formatLocalTime(confirmed.start, confirmed.timeZone)}
            </bdi>{' '}
            · {t(locale, 'roomLabel')} <bdi>{confirmed.room}</bdi>
          </div>
          <div className="text-sm font-bold text-[var(--cf-text)]">
            <bdi>{formatDzd(confirmed.feeCentimes, locale)}</bdi>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <Link href={`/${locale}/visits`} className="cf-btn-primary">
            {t(locale, 'viewMyVisits')}
          </Link>
          <button
            type="button"
            onClick={() => setConfirmed(null)}
            className="cf-btn-secondary"
          >
            {t(locale, 'chooseAnotherSlot')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 scheduler">
      <Link href={backHref} className="cf-btn-secondary text-sm">
        <ArrowLeft size={16} aria-hidden className="forward" />
        {t(locale, 'backToDirectory')}
      </Link>

      <div className="schedule-grid">
        <div className="space-y-5 min-w-0">
          <section className="cf-card profile p-5">
            <Avatar
              name={affiliation.doctorName}
              specialty={affiliation.specialtyCode}
            />
            <div className="space-y-2">
              <span className="inline-block text-xs font-bold px-2.5 py-1 rounded-full bg-[var(--cf-action-soft)] text-[var(--cf-action)]">
                {specLabel}
              </span>
              <h1 className="text-2xl font-bold">
                <bdi>{affiliation.doctorName}</bdi>
              </h1>
              <p className="font-semibold">
                <bdi>{affiliation.clinicName}</bdi>
              </p>
              <p className="text-sm text-[var(--cf-muted)]">
                <bdi>
                  {affiliation.address}
                  {!affiliation.address.includes(affiliation.wilaya) &&
                    ' · ' + affiliation.wilaya}
                </bdi>
              </p>
              <p className="text-sm text-[var(--cf-muted)]">
                {t(locale, 'languagesLabel')}:{' '}
                <strong className="uppercase text-[var(--cf-text)]">
                  <bdi>{affiliation.languages.join(', ')}</bdi>
                </strong>
              </p>
            </div>
          </section>

          <section className="cf-card p-5 space-y-4" aria-busy={loading}>
            <h2 className="icon-line">
              <CalendarDays size={20} aria-hidden />
              {t(locale, 'viewTimes')}
            </h2>
            <div className="day-rail">
              <button
                type="button"
                disabled={submitting}
                aria-pressed={!selectedDate}
                onClick={() => {
                  setSelectedSlot(null);
                  setSelectedDate('');
                  setSubmitError(null);
                }}
                className={
                  selectedDate === ''
                    ? 'cf-btn-primary text-sm'
                    : 'cf-btn-secondary text-sm'
                }
              >
                {t(locale, 'nextAvailable')}
              </button>
              {availableDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={submitting}
                  aria-pressed={visibleDay === d}
                  onClick={() => {
                    setSelectedSlot(null);
                    setSelectedDate(d);
                    setSubmitError(null);
                  }}
                  className={
                    visibleDay === d
                      ? 'cf-btn-primary text-sm'
                      : 'cf-btn-secondary text-sm'
                  }
                >
                  <bdi>
                    {formatLocalDate(
                      d + 'T12:00:00Z',
                      locale,
                      affiliation.timeZone,
                    )}
                  </bdi>
                </button>
              ))}
            </div>

            {loading ? (
              <p role="status">{t(locale, 'loading')}</p>
            ) : visibleSlots.length === 0 ? (
              <p className="text-[var(--cf-muted)] py-4">
                {t(locale, 'noSlotsForDate')}
              </p>
            ) : (
              <div className="space-y-5">
                {morningSlots.length > 0 && (
                  <div className="space-y-2">
                    <h2 className="text-sm font-bold text-[var(--cf-muted)]">
                      <Sun size={17} className="inline" aria-hidden />{' '}
                      {t(locale, 'morningSlots')}
                    </h2>
                    <div className="times">
                      {morningSlots.map((slot) => {
                        const selected =
                          selectedSlot?.slotId === slot.slotId &&
                          selectedSlot.serviceId === slot.serviceId;
                        return (
                          <button
                            key={slot.slotId + slot.serviceId}
                            type="button"
                            aria-pressed={selected}
                            disabled={submitting}
                            onClick={() => {
                              setSelectedSlot(slot);
                              setSubmitError(null);
                              setPendingKey(newIdempotencyKey());
                            }}
                            className={`min-h-[44px] px-4 rounded-xl font-bold border cursor-pointer ${
                              selected
                                ? 'bg-[var(--cf-action)] text-white border-[var(--cf-action)]'
                                : 'bg-[var(--cf-surface)] text-[var(--cf-text)] border-[var(--cf-border)] hover:border-[var(--cf-action)]'
                            }`}
                          >
                            <bdi>
                              {formatLocalTime(slot.startsAt, slot.timeZone)}
                            </bdi>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {afternoonSlots.length > 0 && (
                  <div className="space-y-2">
                    <h2 className="text-sm font-bold text-[var(--cf-muted)]">
                      <Sunset size={17} className="inline" aria-hidden />{' '}
                      {t(locale, 'afternoonSlots')}
                    </h2>
                    <div className="times">
                      {afternoonSlots.map((slot) => {
                        const selected =
                          selectedSlot?.slotId === slot.slotId &&
                          selectedSlot.serviceId === slot.serviceId;
                        return (
                          <button
                            key={slot.slotId + slot.serviceId}
                            type="button"
                            aria-pressed={selected}
                            disabled={submitting}
                            onClick={() => {
                              setSelectedSlot(slot);
                              setSubmitError(null);
                              setPendingKey(newIdempotencyKey());
                            }}
                            className={`min-h-[44px] px-4 rounded-xl font-bold border cursor-pointer ${
                              selected
                                ? 'bg-[var(--cf-action)] text-white border-[var(--cf-action)]'
                                : 'bg-[var(--cf-surface)] text-[var(--cf-text)] border-[var(--cf-border)] hover:border-[var(--cf-action)]'
                            }`}
                          >
                            <bdi>
                              {formatLocalTime(slot.startsAt, slot.timeZone)}
                            </bdi>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        <aside className="summary cf-card p-5 space-y-4">
          <h2 className="icon-line">
            <Clock3 size={20} aria-hidden />
            {t(locale, 'bookingSummary')}
          </h2>

          <div className="summary-name">
            <strong>
              <bdi>{affiliation.doctorName}</bdi>
            </strong>
            <p>
              <bdi>{affiliation.clinicName}</bdi>
            </p>
          </div>
          {submitError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--cf-danger-soft)] text-[var(--cf-danger)] text-sm font-semibold border border-[var(--cf-danger)]/30"
            >
              {submitError}
            </div>
          )}

          {selectedSlot ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--cf-muted)]">
                  {t(locale, 'filterDate')}
                </span>
                <strong className="text-end">
                  <bdi>
                    {formatLocalDate(
                      selectedSlot.startsAt,
                      locale,
                      selectedSlot.timeZone,
                    )}
                  </bdi>
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--cf-muted)]">
                  {{ ar: 'الوقت', fr: 'Heure', en: 'Time' }[locale]}
                </span>
                <strong>
                  <bdi>
                    {formatLocalTime(
                      selectedSlot.startsAt,
                      selectedSlot.timeZone,
                    )}
                  </bdi>
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--cf-muted)]">
                  {t(locale, 'roomLabel')}
                </span>
                <strong>
                  <bdi>{selectedSlot.room}</bdi>
                </strong>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-[var(--cf-border)] text-base">
                <span className="font-semibold">{t(locale, 'feeLabel')}</span>
                <strong className="text-[var(--cf-action)]">
                  <bdi>{formatDzd(selectedSlot.feeCentimes, locale)}</bdi>
                </strong>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[var(--cf-muted)]">
              {
                {
                  ar: 'اختر وقتًا من المواعيد المتاحة.',
                  fr: 'Sélectionnez un horaire disponible.',
                  en: 'Select an available time.',
                }[locale]
              }
            </p>
          )}

          {session ? (
            <button
              type="button"
              disabled={!selectedSlot || loading || submitting || offline}
              onClick={() => void onConfirmBooking()}
              className="cf-btn-primary w-full"
            >
              {submitting ? t(locale, 'confirming') : t(locale, 'confirmOnce')}
            </button>
          ) : (
            <Link
              href={`/${locale}/login?next=${encodeURIComponent(
                `/${locale}/affiliations/${affiliationId}${
                  selectedDate ? `?date=${selectedDate}` : ''
                }`,
              )}`}
              className="cf-btn-primary w-full"
            >
              {t(locale, 'signInToBook')}
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
