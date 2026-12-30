'use client';

import { useCallback, useEffect, useState } from 'react';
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

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams();
    if (searchParams.get('wilaya')) qs.set('wilaya', searchParams.get('wilaya')!);
    if (searchParams.get('specialty'))
      qs.set('specialty', searchParams.get('specialty')!);
    if (searchParams.get('date')) qs.set('date', searchParams.get('date')!);

    try {
      const res = await apiFetch<DirectoryResponse>(
        `/directory${qs.toString() ? `?${qs.toString()}` : ''}`,
      );
      setData(res);
    } catch {
      setError(t(locale, 'errorNetwork'));
    } finally {
      setLoading(false);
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
    router.push(`/${locale}${qs.toString() ? `?${qs.toString()}` : ''}`);
  }

  function onReset() {
    setWilaya('');
    setSpecialty('');
    setDate('');
    router.push(`/${locale}`);
  }

  function specialtyLabel(
    item: DirectoryItem['specialtyLabels'],
  ): string {
    if (locale === 'ar') return item.ar;
    if (locale === 'fr') return item.fr;
    return item.en;
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--cf-text)]">
          {t(locale, 'directoryTitle')}
        </h1>
        <p className="text-[var(--cf-muted)]">{t(locale, 'directorySubtitle')}</p>
      </section>

      <form
        onSubmit={onSubmit}
        className="cf-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
      >
        <div>
          <label
            htmlFor="filter-wilaya"
            className="block text-sm font-semibold mb-1"
          >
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
            {t(locale, 'applyFilters')}
          </button>
          <button type="button" onClick={onReset} className="cf-btn-secondary">
            {t(locale, 'resetFilters')}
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
          <h2 className="text-lg font-bold">{t(locale, 'noResultsTitle')}</h2>
          <p className="text-[var(--cf-muted)]">{t(locale, 'noResultsBody')}</p>
        </div>
      )}

      {!loading && !error && data && data.items.length > 0 && (
        <ul className="grid grid-cols-1 gap-4 list-none p-0 m-0">
          {data.items.map((item) => {
            const href = `/${locale}/affiliations/${item.affiliationId}${
              date ? `?date=${encodeURIComponent(date)}` : ''
            }`;
            return (
              <li
                key={item.affiliationId}
                className="cf-card p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-block text-xs font-bold px-2.5 py-1 rounded-full bg-[var(--cf-action-soft)] text-[var(--cf-action)]">
                      {specialtyLabel(item.specialtyLabels)}
                    </span>
                    <span className="text-xs font-semibold text-[var(--cf-muted)]">
                      {item.wilaya} · {item.commune}
                    </span>
                    {item.defaultRoom && (
                      <span className="text-xs font-semibold text-[var(--cf-muted)]">
                        · {t(locale, 'roomLabel')} <bdi>{item.defaultRoom}</bdi>
                      </span>
                    )}
                  </div>

                  <h2 className="text-xl font-bold text-[var(--cf-text)]">
                    <bdi>{item.doctorName}</bdi>
                  </h2>
                  <p className="text-sm font-semibold text-[var(--cf-text)]">
                    <bdi>{item.clinicName}</bdi>
                  </p>
                  <p className="text-sm text-[var(--cf-muted)]">{item.address}</p>

                  <div className="flex flex-wrap items-center gap-4 text-sm text-[var(--cf-muted)] pt-1">
                    <span>
                      {t(locale, 'feeLabel')}:{' '}
                      <strong className="text-[var(--cf-text)]">
                        <bdi>{formatDzd(item.minFeeCentimes, locale)}</bdi>
                      </strong>
                    </span>
                    <span>
                      {t(locale, 'languagesLabel')}:{' '}
                      <strong className="text-[var(--cf-text)] uppercase">
                        <bdi>{item.languages.join(', ')}</bdi>
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-[var(--cf-border)]">
                  <div className="text-start lg:text-end">
                    <div className="text-xs text-[var(--cf-muted)]">
                      {t(locale, 'nextAvailable')}
                    </div>
                    {item.nextAvailableAt ? (
                      <>
                        <div className="font-bold text-[var(--cf-action)]">
                          <bdi>
                            {formatLocalDate(
                              item.nextAvailableAt,
                              locale,
                              item.timeZone,
                            )}{' '}
                            · {formatLocalTime(item.nextAvailableAt, item.timeZone)}
                          </bdi>
                        </div>
                        <div className="text-xs text-[var(--cf-muted)]">
                          {t(locale, 'availableSeats', {
                            count: item.availableCount,
                          })}
                        </div>
                      </>
                    ) : (
                      <div className="text-sm text-[var(--cf-muted)]">
                        {t(locale, 'noSlotsForDate')}
                      </div>
                    )}
                  </div>

                  <Link href={href} className="cf-btn-primary whitespace-nowrap">
                    {t(locale, 'viewTimes')}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
