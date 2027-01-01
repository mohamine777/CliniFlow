'use client';

import { useRef, useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Languages,
  MapPin,
  Sun,
  Sunset,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  formatDzd,
  getWilayaLabel,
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
import { words } from './Care';
import { Avatar } from './Avatar';
import { Ticket } from './Tickets';
import { Button, Calendar, Skeleton, useToast } from './ui';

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
  const backHref = `/${locale}${backParams.size ? `?${backParams.toString()}` : ''}`;
  const initialDate = searchParams.get('date') ?? '';
  const { session, offline } = useAuth();
  const { notify } = useToast();
  const w=words(locale);
  const [family,setFamily]=useState<{id:string;name:string}[]>([]);
  const [familyId,setFamilyId]=useState('');
  const [publicProfile,setPublicProfile]=useState<{photo?:string;bio?:string;qualifications?:string;ratings?:{doctorAverage:number|null;doctorCount:number;clinicAverage:number|null;clinicCount:number}}|null>(null);
  useEffect(()=>{setFamily([]);setFamilyId('');if(session)apiFetch<{id:string;name:string}[]>('/me/care/family').then(setFamily).catch(()=>{/* Optional data can be unavailable. */})},[session?.user.id]);
  useEffect(()=>{apiFetch<typeof publicProfile>('/care/profile/'+affiliationId).then(setPublicProfile).catch(()=>{/* Optional data can be unavailable. */})},[affiliationId]);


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
          ...(familyId?{familyMemberId:familyId}:{}),
        }),
      });
      setConfirmed(booking);
      notify(t(locale, 'bookingConfirmedTitle'), 'success');
      setPendingKey(newIdempotencyKey());
      void loadSlots(selectedDate);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const msg =
          err.code === 'SLOT_TAKEN' || err.code === 'SLOT_UNAVAILABLE'
            ? t(locale, 'taken')
            : err.code === 'SHIFT_FULL'
              ? t(locale, 'errorShiftFull')
              : err.code === 'DUPLICATE_SHIFT_BOOKING'
                ? t(locale, 'errorDuplicateBooking')
                : err.code === 'PRACTITIONER_CONFLICT'
                  ? t(locale, 'errorPractitionerConflict')
                  : err.status === 401
                    ? t(locale, 'errorSessionExpired')
                    : t(locale, 'errorGeneric');
        setSubmitError(msg);
        notify(msg, 'error');
        if (err.code === 'SLOT_TAKEN' || err.code === 'SLOT_UNAVAILABLE') {
          setPendingKey(newIdempotencyKey());
          void loadSlots(selectedDate);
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
      <div className="cf-card" style={{ padding: 28, display: 'grid', gap: 16 }}>
        <Skeleton height={28} width="45%" />
        <Skeleton height={16} width="70%" />
        <Skeleton height={120} width="100%" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <div>
          <Link href={backHref} className="cf-btn cf-btn-secondary cf-btn-sm">
            <ArrowLeft size={16} className="cf-flip-rtl" aria-hidden />
            <span>{t(locale, 'backToDirectory')}</span>
          </Link>
        </div>
        <div role="alert" className="cf-alert cf-alert-error">
          {loadError}
        </div>
      </div>
    );
  }

  if (!payload) return null;

  const { affiliation, slots, availableDates } = payload;
  const visibleDay = selectedDate || slots[0]?.localDate || '';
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
      <div className="cf-card cf-receipt">
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: 'var(--cf-success-soft)',
            color: 'var(--cf-success)',
            display: 'grid',
            placeItems: 'center',
            margin: '0 auto',
          }}
        >
          <CheckCircle2 size={30} aria-hidden />
        </div>
        <div>
          <h1 style={{ fontSize: 24 }}>{t(locale, 'bookingConfirmedTitle')}</h1>
          <p style={{ color: 'var(--cf-muted)', marginTop: 6, fontSize: 14 }}>
            {t(locale, 'bookingConfirmedBody')}
          </p>
        </div>

        <div className="cf-receipt-box">
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--cf-primary-hover)' }}>
            {t(locale, 'ticketLabel')}
          </span>
          <strong style={{ fontSize: 38, fontWeight: 800, color: 'var(--cf-primary)', lineHeight: 1.1 }}>
            <bdi>{confirmed.ticketNumber}</bdi>
          </strong>
          <Ticket appointmentId={confirmed.id} locale={locale} />
          <div style={{ fontWeight: 700, marginTop: 4 }}>
            <bdi>{confirmed.clinicName}</bdi> · <bdi>{confirmed.doctorName}</bdi>
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--cf-muted)' }}>
            <bdi>
              {formatLocalDate(confirmed.start, locale, confirmed.timeZone)} ·{' '}
              {formatLocalTime(confirmed.start, confirmed.timeZone)}
            </bdi>{' '}
            · {t(locale, 'roomLabel')} <bdi>{confirmed.room}</bdi>
          </div>
          <strong style={{ fontSize: 16, color: 'var(--cf-dark)' }}>
            <bdi>{formatDzd(confirmed.feeCentimes, locale)}</bdi>
          </strong>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
          <Link href={`/${locale}/visits`} className="cf-btn cf-btn-primary">
            {t(locale, 'viewMyVisits')}
          </Link>
          <Button variant="secondary" onClick={() => setConfirmed(null)}>
            {t(locale, 'chooseAnotherSlot')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="emerald-booking" style={{ display: 'grid', gap: 20 }}>
      <div>
        <Link href={backHref} className="cf-btn cf-btn-secondary cf-btn-sm">
          <ArrowLeft size={16} className="cf-flip-rtl" aria-hidden />
          <span>{t(locale, 'backToDirectory')}</span>
        </Link>
      </div>

      <div className="cf-booking-grid">
        <div style={{ display: 'grid', gap: 18, minWidth: 0 }}>
          <section className="cf-card emerald-booking-doctor" style={{ padding: 24, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            {publicProfile?.photo?<img src={publicProfile.photo} className="care-avatar" alt={affiliation.doctorName}/>:<Avatar name={affiliation.doctorName} specialty={affiliation.specialtyCode} />}
            <div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 200 }}>
              <span className="cf-specialty-badge" data-specialty={affiliation.specialtyCode} style={{ justifySelf: 'start' }}>
                {specLabel}
              </span>
              <h1 style={{ fontSize: 22 }}>
                <bdi>{affiliation.doctorName}</bdi>
              </h1>
              <p className="cf-doc-line">
                <Building2 size={15} aria-hidden />
                <strong><bdi>{affiliation.clinicName}</bdi></strong>
              </p>
              <p className="cf-doc-line is-muted">
                <MapPin size={15} aria-hidden />
                <bdi>
                  {affiliation.address.replace(
                    new RegExp(`,\\s*${affiliation.wilaya}$`, 'i'),
                    '',
                  )}{' '}
                  · {getWilayaLabel(affiliation.wilaya, locale)}
                </bdi>
              </p>
              <p className="cf-doc-line is-muted">
                <Languages size={15} aria-hidden />
                <bdi dir="ltr">{affiliation.languages.join(' · ').toUpperCase()}</bdi>
              </p>
              <strong className="emerald-fee">{t(locale, "feeLabel")} : <bdi>{formatDzd(affiliation.minFeeCentimes,locale)}</bdi></strong>
            </div>
          </section>

          <section className="cf-card" style={{ padding: 22, display: 'grid', gap: 18 }} aria-busy={loading}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <h2 style={{ fontSize: 17, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <CalendarDays size={18} style={{ color: 'var(--cf-primary)' }} aria-hidden />
                <span>{w('اختر التاريخ والوقت','Choisir une date et un horaire','Choose a date and time')}</span>
              </h2>
              <Button
                variant={!selectedDate ? 'primary' : 'secondary'}
                size="sm"
                disabled={submitting}
                onClick={() => {
                  setSelectedSlot(null);
                  setSelectedDate('');
                  setSubmitError(null);
                }}
              >
                {t(locale, 'nextAvailable')}
              </Button>
            </div>

            <div className="cf-booking-slots-grid">
              <Calendar
                locale={locale}
                selectedDate={visibleDay}
                highlightedDates={availableDates}
                onSelect={(iso) => {
                  setSelectedSlot(null);
                  setSelectedDate(iso);
                  setSubmitError(null);
                }}
              />

              <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
                {loading ? (
                  <div style={{ display: 'grid', gap: 10 }}>
                    <Skeleton height={20} width="40%" />
                    <Skeleton height={44} width="100%" />
                  </div>
                ) : visibleSlots.length === 0 ? (
                  <p style={{ color: 'var(--cf-muted)', fontSize: 14, paddingBlock: 12 }}>
                    {t(locale, 'noSlotsForDate')}
                  </p>
                ) : (
                  <>
                    {morningSlots.length > 0 && (
                      <div style={{ display: 'grid', gap: 10 }}>
                        <h3 style={{ fontSize: 13.5, color: 'var(--cf-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Sun size={15} aria-hidden />
                          {t(locale, 'morningSlots')}
                        </h3>
                        <div className="cf-times-grid">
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
                                className={`cf-time-btn${selected ? ' is-selected' : ''}`}
                              >
                                <bdi>{formatLocalTime(slot.startsAt, slot.timeZone)}</bdi>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {afternoonSlots.length > 0 && (
                      <div style={{ display: 'grid', gap: 10 }}>
                        <h3 style={{ fontSize: 13.5, color: 'var(--cf-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Sunset size={15} aria-hidden />
                          {t(locale, 'afternoonSlots')}
                        </h3>
                        <div className="cf-times-grid">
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
                                className={`cf-time-btn${selected ? ' is-selected' : ''}`}
                              >
                                <bdi>{formatLocalTime(slot.startsAt, slot.timeZone)}</bdi>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>
        </div>

        <aside className="cf-card cf-summary">
          <h2 style={{ fontSize: 17, display: 'inline-flex', alignItems: 'center', gap: 8, paddingBottom: 12, borderBottom: '1px solid var(--cf-border)' }}>
            <Clock3 size={18} style={{ color: 'var(--cf-primary)' }} aria-hidden />
            <span>{t(locale, 'bookingSummary')}</span>
          </h2>

          <div>
            <strong><bdi>{affiliation.doctorName}</bdi></strong>
            <p style={{ fontSize: 13, color: 'var(--cf-muted)', marginTop: 2 }}>
              <bdi>{affiliation.clinicName}</bdi>
            </p>
          </div>

          {submitError && (
            <div role="alert" className="cf-alert cf-alert-error">
              {submitError}
            </div>
          )}

          {selectedSlot ? (
            <div style={{ display: 'grid', gap: 10 }}>
              <div className="cf-summary-row">
                <span>{t(locale, 'filterDate')}</span>
                <strong>
                  <bdi>{formatLocalDate(selectedSlot.startsAt, locale, selectedSlot.timeZone)}</bdi>
                </strong>
              </div>
              <div className="cf-summary-row">
                <span>{{ ar: 'الوقت', fr: 'Heure', en: 'Time' }[locale]}</span>
                <strong>
                  <bdi>{formatLocalTime(selectedSlot.startsAt, selectedSlot.timeZone)}</bdi>
                </strong>
              </div>
              <div className="cf-summary-row">
                <span>{t(locale, 'roomLabel')}</span>
                <strong><bdi>{selectedSlot.room}</bdi></strong>
              </div>
              <div className="cf-summary-row"><span>{w("الاستشارة","Consultation","Consultation")}</span><strong>{specLabel}</strong></div>
              <div className="cf-summary-row cf-summary-total">
                <span>{t(locale, 'feeLabel')}</span>
                <strong><bdi>{formatDzd(selectedSlot.feeCentimes, locale)}</bdi></strong>
              </div>
            </div>
          ) : (
            <p style={{ fontSize: 13.5, color: 'var(--cf-muted)' }}>
              {{ ar: 'اختر وقتًا من التقويم لتأكيد الحجز.', fr: 'Sélectionnez un créneau pour confirmer.', en: 'Select a time slot to confirm your visit.' }[locale]}
            </p>
          )}

          {publicProfile?.bio&&<p className="care-text">{publicProfile.bio}</p>}
          {publicProfile?.qualifications&&<p className="care-text">{publicProfile.qualifications}</p>}
          {publicProfile?.ratings&&<div className="care-rating-summary"><span>{w('الطبيب','Médecin','Doctor')}: {publicProfile.ratings.doctorCount?'★ '+publicProfile.ratings.doctorAverage+'/5 ('+publicProfile.ratings.doctorCount+')':w('لا تقييمات','Aucun avis','No ratings')}</span><span>{w('العيادة','Clinique','Clinic')}: {publicProfile.ratings.clinicCount?'★ '+publicProfile.ratings.clinicAverage+'/5 ('+publicProfile.ratings.clinicCount+')':w('لا تقييمات','Aucun avis','No ratings')}</span></div>}
          {session&&family.length>0&&<label className="care-book-for">{w('الحجز لـ','Réserver pour','Book for')}<select value={familyId} onChange={e=>{setFamilyId(e.target.value);setPendingKey(newIdempotencyKey())}}><option value="">{w('نفسي','Moi-même','Myself')}</option>{family.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
          {session ? (
            <Button
              fullWidth
              size="lg"
              loading={submitting}
              disabled={!selectedSlot || loading || offline}
              onClick={() => void onConfirmBooking()}
            >
              {submitting ? t(locale, 'confirming') : t(locale, 'confirmOnce')}
            </Button>
          ) : (
            <Link
              href={`/${locale}/login?next=${encodeURIComponent(
                `/${locale}/affiliations/${affiliationId}${selectedDate ? `?date=${selectedDate}` : ''}`,
              )}`}
              className="cf-btn cf-btn-primary cf-btn-lg cf-btn-full"
            >
              {t(locale, 'signInToBook')}
            </Link>
          )}
          <p className="emerald-summary-note">{w("تتوفر تذكرة QR بعد تأكيد الحجز.","Votre billet QR sera disponible après confirmation.","Your QR ticket will be available after confirmation.")}</p>
        </aside>
      </div>
    </div>
  );
}
