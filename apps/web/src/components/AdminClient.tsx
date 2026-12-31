'use client';
import { Clinical } from './Clinical';
import { Billing } from './Billing';
import { Queue } from './Queue';
import { Operations } from './Operations';

import { useEffect, useState } from 'react';
import { Hospital, MapPin, UsersRound, CalendarCheck } from 'lucide-react';
import Link from 'next/link';
import { t, type Locale } from '@cliniflow/contracts';
import {
  formatLocalDate,
  formatLocalTime,
  apiFetch,
  ApiClientError,
} from '@/lib/api';
import { useAuth } from './AuthProvider';

interface ClinicOverview {
  upcoming: { start: string; practitioner: string; room: string }[];
  clinic: {
    id: string;
    name: string;
    slug: string;
    publicationStatus: string;
    wilaya: string;
    commune: string;
    address: string;
    timeZone: string;
  };
  patientCount: number;
  confirmedAppointments: number;
}

export function AdminClient({ locale }: { locale: Locale }) {
  const { session, loading: authLoading } = useAuth();
  const [selectedClinicId, setSelectedClinicId] = useState<string>('');
  const [overview, setOverview] = useState<ClinicOverview | null>(null);
  const [revision, refresh] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const first = session?.memberships[0]?.clinicId ?? '';
    if (first && !selectedClinicId) {
      setSelectedClinicId(first);
    }
  }, [session, selectedClinicId]);

  useEffect(() => {
    if (!session || !selectedClinicId) return;
    let active = true;
    setError(null);
    apiFetch<ClinicOverview>(`/clinics/${selectedClinicId}/overview`)
      .then((data) => {
        if (active) setOverview(data);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 403) {
          setError(t(locale, 'adminDenied'));
        } else {
          setError(t(locale, 'errorNetwork'));
        }
      });
    return () => {
      active = false;
    };
  }, [session, selectedClinicId, locale, revision]);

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
          <Hospital aria-hidden />
        </div>
        <h1 className="text-2xl font-bold">{t(locale, 'adminTitle')}</h1>
        <p className="text-[var(--cf-muted)]">
          {t(locale, 'adminSignInRequired')}
        </p>
        <Link
          href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/admin`)}`}
          className="cf-btn-primary"
        >
          {t(locale, 'navLogin')}
        </Link>
      </div>
    );
  }

  if (session.memberships.length === 0) {
    return (
      <div className="cf-card p-8 text-center space-y-3">
        <h1 className="text-2xl font-bold">{t(locale, 'adminTitle')}</h1>
        <p className="text-[var(--cf-danger)] font-semibold">
          {t(locale, 'adminDenied')}
        </p>
        <p className="text-sm text-[var(--cf-muted)]">
          {t(locale, 'adminBoundaryNote')}
        </p>
      </div>
    );
  }

  const roles =
    session.memberships.find((m) => m.clinicId === selectedClinicId)?.roles ??
    [];
  const label = roles.includes('clinic_admin')
    ? { ar: 'إدارة العيادة', fr: 'Administration', en: 'Clinic administration' }
    : roles.includes('secretary')
      ? { ar: 'الاستقبال', fr: 'Accueil de la clinique', en: 'Reception' }
      : { ar: 'مساحة الطبيب', fr: 'Espace médecin', en: 'Doctor workspace' };
  const mine =
    roles.includes('doctor') &&
    !roles.includes('clinic_admin') &&
    !roles.includes('secretary');
  return (
    <div className="staff space-y-6">
      <div className="page-title">
        <div className="glyph">
          <Hospital aria-hidden />
        </div>
        <div>
          <h1 className="text-2xl font-bold">{label[locale]}</h1>
          <p className="text-[var(--cf-muted)]">
            <bdi>{session.user.displayName}</bdi>
          </p>
        </div>
      </div>

      <div className="p-3 rounded-xl bg-[var(--cf-action-soft)] text-sm text-[var(--cf-text)]">
        {t(locale, 'adminBoundaryNote')}
      </div>

      {session.memberships.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {session.memberships.map((m) => (
            <button
              key={m.clinicId}
              type="button"
              onClick={() => setSelectedClinicId(m.clinicId)}
              className={
                selectedClinicId === m.clinicId
                  ? 'cf-btn-primary text-sm'
                  : 'cf-btn-secondary text-sm'
              }
            >
              <bdi>{m.clinicName}</bdi>
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="cf-card p-4 border-[var(--cf-danger)] bg-[var(--cf-danger-soft)] text-[var(--cf-danger)]"
        >
          {error}
        </div>
      )}

      {overview?.clinic.id === selectedClinicId && (
        <>
          {' '}
          <Queue
            key={'queue-' + selectedClinicId}
            locale={locale}
            clinic={selectedClinicId}
            roles={roles}
          />
          {(roles.includes('clinic_admin') || roles.includes('secretary')) && (
            <Billing
              key={'billing-' + selectedClinicId}
              clinic={selectedClinicId}
              locale={locale}
              admin={roles.includes('clinic_admin')}
            />
          )}
          {roles.includes('doctor') && (
            <Clinical
              key={'chart-' + selectedClinicId}
              clinic={selectedClinicId}
              locale={locale}
            />
          )}
          <Operations
            key={selectedClinicId}
            clinic={selectedClinicId}
            roles={roles}
            locale={locale}
            refresh={() => refresh((n) => n + 1)}
          />
        </>
      )}
      {overview && overview.clinic.id === selectedClinicId && (
        <>
          <div className="stats">
            <div className="cf-card facility space-y-2">
              <h2 className="text-lg font-bold">
                {t(locale, 'adminClinicInfo')}
              </h2>
              <p className="font-semibold text-[var(--cf-action)]">
                <bdi>{overview.clinic.name}</bdi>
              </p>
              <p className="text-sm text-[var(--cf-muted)]">
                <MapPin className="inline" size={16} aria-hidden />{' '}
                <bdi>
                  {overview.clinic.address}
                  {!overview.clinic.address.includes(overview.clinic.wilaya) &&
                    ' · ' + overview.clinic.wilaya}
                </bdi>
              </p>
              <p className="text-sm">
                {t(locale, 'adminPublication')}:{' '}
                <strong>
                  {overview.clinic.publicationStatus === 'published'
                    ? t(locale, 'adminPublished')
                    : t(locale, 'adminUnpublished')}
                </strong>
              </p>
            </div>

            <div className="cf-card metric">
              <UsersRound aria-hidden />
              <h2>{t(locale, 'adminPatientCount')}</h2>
              <strong>{overview.patientCount}</strong>
            </div>
            <div className="cf-card metric">
              <CalendarCheck aria-hidden />
              <h2>
                {
                  {
                    ar: 'المواعيد المؤكدة',
                    fr: 'Rendez-vous confirmés',
                    en: 'Confirmed visits',
                  }[locale]
                }
              </h2>
              <strong>{overview.confirmedAppointments}</strong>
            </div>
          </div>
          <section className="agenda cf-card">
            <h2 className="icon-line">
              <CalendarCheck size={20} aria-hidden />
              {
                (mine
                  ? {
                      ar: 'مواعيدي القادمة',
                      fr: 'Mes prochains rendez-vous',
                      en: 'My upcoming visits',
                    }
                  : {
                      ar: 'المواعيد القادمة',
                      fr: 'Prochains rendez-vous',
                      en: 'Upcoming visits',
                    })[locale]
              }
            </h2>
            {overview.upcoming.length === 0 ? (
              <p>
                {
                  {
                    ar: 'لا توجد مواعيد قادمة',
                    fr: 'Aucun rendez-vous à venir',
                    en: 'No upcoming visits',
                  }[locale]
                }
              </p>
            ) : (
              <ul>
                {overview.upcoming.map((visit, index) => (
                  <li key={visit.start + index}>
                    <time dateTime={visit.start}>
                      <bdi>
                        {formatLocalTime(visit.start, overview.clinic.timeZone)}
                      </bdi>
                    </time>
                    <bdi>
                      {formatLocalDate(
                        visit.start,
                        locale,
                        overview.clinic.timeZone,
                      )}
                    </bdi>
                    <strong>
                      <bdi>{visit.practitioner}</bdi>
                    </strong>
                    <span>
                      {t(locale, 'roomLabel')} <bdi>{visit.room}</bdi>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
