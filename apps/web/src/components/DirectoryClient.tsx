'use client';

import { useRef, useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Clock3,
  Languages,
  MapPin,
  RotateCcw,
  Search,
  Stethoscope,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { Waves } from './Waves';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  formatDzd,
  t,
  type DirectoryItem,
  type Locale,
} from '@cliniflow/contracts';
import { apiFetch, formatLocalDate, formatLocalTime } from '@/lib/api';

interface DirectoryResponse {
  items: DirectoryItem[];
  filters: {
    wilayas: string[];
    specialties: Array<{
      code: string;
      labelAr: string;
      labelFr: string;
      labelEn: string;
    }>;
  };
}

export function DirectoryClient({ locale }: { locale: Locale }) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [wilaya, setWilaya] = useState(searchParams.get('wilaya') ?? '');
  const [specialty, setSpecialty] = useState(
    searchParams.get('specialty') ?? '',
  );
  const [date, setDate] = useState(searchParams.get('date') ?? '');

  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const request = useRef(0);
  const loadDirectory = useCallback(async () => {
    const version = ++request.current;
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams();
    if (searchParams.get('wilaya'))
      qs.set('wilaya', searchParams.get('wilaya')!);
    if (searchParams.get('specialty'))
      qs.set('specialty', searchParams.get('specialty')!);
    if (searchParams.get('date')) qs.set('date', searchParams.get('date')!);

    try {
      const res = await apiFetch<DirectoryResponse>(
        `/directory${qs.toString() ? `?${qs.toString()}` : ''}`,
      );
      if (request.current === version) setData(res);
    } catch {
      if (request.current === version) setError(t(locale, 'errorNetwork'));
    } finally {
      if (request.current === version) setLoading(false);
    }
  }, [searchParams, locale]);

  useEffect(() => {
    setWilaya(searchParams.get('wilaya') ?? '');
    setSpecialty(searchParams.get('specialty') ?? '');
    setDate(searchParams.get('date') ?? '');
    void loadDirectory();
  }, [searchParams, loadDirectory]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (wilaya) qs.set('wilaya', wilaya);
    if (specialty) qs.set('specialty', specialty);
    if (date) qs.set('date', date);
    router.push(`/${locale}?${qs.toString() || 'search=all'}`);
  }

  function onReset() {
    setWilaya('');
    setSpecialty('');
    setDate('');
    router.push(`/${locale}`);
  }

  function specialtyLabel(item: DirectoryItem['specialtyLabels']): string {
    if (locale === 'ar') return item.ar;
    if (locale === 'fr') return item.fr;
    return item.en;
  }

  const copy = {
    ar: {
      title: 'ابحث عن طبيب',
      accent: 'بالقرب منك',
      sub: 'قارن الأسعار والمواعيد واحجز الوقت الذي يناسبك.',
      results: 'نتائج البحث',
      sort: 'الأقرب موعدًا',
      fee: 'الأقل سعرًا',
      clear: 'مسح الفلاتر',
    },
    fr: {
      title: 'Trouvez un médecin',
      accent: 'près de chez vous',
      sub: 'Comparez les tarifs et réservez le créneau qui vous convient.',
      results: 'Résultats',
      sort: 'Disponibilité la plus proche',
      fee: 'Tarif croissant',
      clear: 'Effacer les filtres',
    },
    en: {
      title: 'Find a doctor',
      accent: 'near you',
      sub: 'Compare fees and book a time that works for you.',
      results: 'Search results',
      sort: 'Earliest available',
      fee: 'Lowest fee',
      clear: 'Clear filters',
    },
  }[locale];
  const [byFee, setByFee] = useState(false);
  const items = [...(data?.items ?? [])].sort((a, b) =>
    byFee
      ? a.minFeeCentimes - b.minFeeCentimes
      : (a.nextAvailableAt ?? 'Z').localeCompare(b.nextAvailableAt ?? 'Z'),
  );
  const applied = searchParams.toString();
  return (
    <div className={searchParams.size ? 'directory filtered' : 'directory'}>
      <section className="hero">
        <Waves />
        <span className="hero-stamp">
          <CalendarDays size={15} aria-hidden />
          {
            {
              ar: 'حجز المواعيد عبر الإنترنت',
              fr: 'Prise de rendez-vous en ligne',
              en: 'Online appointment booking',
            }[locale]
          }
        </span>
        <div className="intro">
          <h1>
            {copy.title} <em>{copy.accent}</em>
          </h1>
          <p>{copy.sub}</p>
        </div>
      </section>

      <form onSubmit={onSubmit} className="cf-card searchbar">
        <div>
          <label
            htmlFor="filter-wilaya"
            className="block text-sm font-semibold mb-1"
          >
            <MapPin size={17} aria-hidden />
            {t(locale, 'filterWilaya')}
          </label>
          <select
            id="filter-wilaya"
            value={wilaya}
            onChange={(e) => setWilaya(e.target.value)}
            className="cf-input"
          >
            <option value="">{t(locale, 'allWilayas')}</option>
            {(data?.filters.wilayas ?? []).map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-specialty"
            className="block text-sm font-semibold mb-1"
          >
            <Stethoscope size={17} aria-hidden />
            {t(locale, 'filterSpecialty')}
          </label>
          <select
            id="filter-specialty"
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
            className="cf-input"
          >
            <option value="">{t(locale, 'allSpecialties')}</option>
            {(data?.filters.specialties ?? []).map((sp) => (
              <option key={sp.code} value={sp.code}>
                {locale === 'ar'
                  ? sp.labelAr
                  : locale === 'fr'
                    ? sp.labelFr
                    : sp.labelEn}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-date"
            className="block text-sm font-semibold mb-1"
          >
            <CalendarDays size={17} aria-hidden />
            {t(locale, 'filterDate')}
          </label>
          <input
            id="filter-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="cf-input"
          />
        </div>

        <div className="flex gap-2">
          <button type="submit" className="cf-btn-primary flex-1">
            <Search size={19} aria-hidden />
            {t(locale, 'applyFilters')}
          </button>
          <button
            type="button"
            onClick={onReset}
            title={copy.clear}
            aria-label={copy.clear}
            className="cf-btn-secondary reset"
          >
            <RotateCcw size={18} aria-hidden />
          </button>
        </div>
      </form>

      {loading && (
        <div
          role="status"
          className="cf-card p-8 text-center text-[var(--cf-muted)]"
        >
          {t(locale, 'loading')}
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="cf-card p-6 border-[var(--cf-danger)] bg-[var(--cf-danger-soft)] text-[var(--cf-danger)] flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadDirectory()}
            className="cf-btn-secondary"
          >
            {t(locale, 'retry')}
          </button>
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <div className="cf-card p-8 text-center space-y-2">
          <Search className="mx-auto text-blue-700" aria-hidden />
          <h2 className="text-lg font-bold">{t(locale, 'noResultsTitle')}</h2>
          <p className="text-[var(--cf-muted)]">{t(locale, 'noResultsBody')}</p>
          <button className="cf-btn-secondary" onClick={onReset}>
            {copy.clear}
          </button>
        </div>
      )}

      {!loading && !error && data && data.items.length > 0 && (
        <>
          <div className="results-bar">
            <h2 aria-live="polite">
              {copy.results} <span>{items.length}</span>
            </h2>
            <select
              aria-label={
                { ar: 'ترتيب حسب', fr: 'Trier par', en: 'Sort by' }[locale]
              }
              value={byFee ? 'fee' : 'time'}
              onChange={(e) => setByFee(e.target.value === 'fee')}
            >
              <option value="time">{copy.sort}</option>
              <option value="fee">{copy.fee}</option>
            </select>
          </div>
          <ul className="results">
            {items.map((item) => {
              const href = `/${locale}/affiliations/${item.affiliationId}${applied ? '?' + applied : ''}`;
              return (
                <li key={item.affiliationId} className="cf-card result">
                  <div className="person">
                    <Avatar
                      name={item.doctorName}
                      specialty={item.specialtyCode}
                    />
                    <div>
                      <h3>
                        <Link href={href}>
                          <bdi>{item.doctorName}</bdi>
                        </Link>
                      </h3>
                      <p className="specialty">
                        {specialtyLabel(item.specialtyLabels)}
                      </p>
                      <p className="detail">
                        <Languages aria-hidden size={16} />
                        <bdi dir="ltr">
                          {item.languages.join(' · ').toUpperCase()}
                        </bdi>
                      </p>
                    </div>
                  </div>
                  <div className="clinic">
                    <p className="detail">
                      <Building2 size={17} aria-hidden />
                      <strong>
                        <bdi>{item.clinicName}</bdi>
                      </strong>
                    </p>
                    <p className="detail">
                      <MapPin size={17} aria-hidden />
                      <bdi>
                        {item.address}
                        {!item.address.includes(item.commune) &&
                          ' · ' + item.commune}
                        {item.commune !== item.wilaya && ' · ' + item.wilaya}
                      </bdi>
                    </p>
                    <p className="detail">
                      <span>{t(locale, 'feeLabel')}</span>
                      <strong>
                        <bdi>{formatDzd(item.minFeeCentimes, locale)}</bdi>
                      </strong>
                      {item.defaultRoom && (
                        <span>
                          {' '}
                          · {t(locale, 'roomLabel')}{' '}
                          <bdi>{item.defaultRoom}</bdi>
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="availability">
                    {item.nextAvailableAt ? (
                      <>
                        <p>
                          <Clock3 size={15} aria-hidden />
                          {t(locale, 'nextAvailable')}
                        </p>
                        <strong>
                          <bdi>
                            {formatLocalDate(
                              item.nextAvailableAt,
                              locale,
                              item.timeZone,
                            )}{' '}
                            ·{' '}
                            {formatLocalTime(
                              item.nextAvailableAt,
                              item.timeZone,
                            )}
                          </bdi>
                        </strong>
                        <span className="seat-count">
                          {t(locale, 'availableSeats', {
                            count: item.availableCount,
                          })}
                        </span>
                      </>
                    ) : (
                      <p>{t(locale, 'noSlotsForDate')}</p>
                    )}
                    <Link href={href} className="cf-btn-primary">
                      {t(locale, 'viewTimes')}
                      <ArrowRight className="forward" size={17} aria-hidden />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
