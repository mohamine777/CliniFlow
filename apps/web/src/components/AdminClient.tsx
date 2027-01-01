'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  CalendarCheck,
  Hospital,
  LayoutDashboard,
  MapPin,
  Radio,
  Settings,
  SlidersHorizontal,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import { getWilayaLabel, t, type Locale } from '@cliniflow/contracts';
import {
  formatLocalDate,
  formatLocalTime,
  apiFetch,
  ApiClientError,
} from '@/lib/api';
import { useAuth } from './AuthProvider';
import { Queue } from './Queue';
import { StaffCare } from './Care';
import { Operations } from './Operations';
import {
  DataTable,
  Button,
  EmptyState,
  Sidebar,
  Skeleton,
  StatCard,
  StatusBadge,
  type Column,
} from './ui';

interface UpcomingVisit {
  start: string;
  practitioner: string;
  room: string;
}

interface ClinicOverview {
  upcoming: UpcomingVisit[];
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

type WorkspaceSection = 'overview' | 'queue' | 'operations' | 'care' | 'settings';

export function AdminClient({ locale }: { locale: Locale }) {
  const { session, loading: authLoading } = useAuth();
  const [selectedClinicId, setSelectedClinicId] = useState<string>('');
  const [overview, setOverview] = useState<ClinicOverview | null>(null);
  const [revision, refresh] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<WorkspaceSection>('overview');
  const [collapsed, setCollapsed] = useState(false);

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

  const copy = {
    ar: {
      navOverview: 'نظرة عامة',
      navQueue: 'الطابور المباشر',
      navOps: 'الإدارة والعمليات',
      navSettings: 'بيانات العيادة',
      workspaceLabel: 'مساحة العمل',
      confirmed: 'المواعيد المؤكدة',
      upcomingCount: 'المواعيد القادمة',
      upcomingTitle: 'جدول المواعيد القادمة',
      searchVisits: 'ابحث بالطبيب أو الغرفة...',
      noUpcoming: 'لا توجد مواعيد قادمة',
      colTime: 'الوقت',
      colDate: 'التاريخ',
      colDoctor: 'الطبيب',
      colRoom: 'الغرفة',
      analyticsTitle: 'توزيع أقرب 8 مواعيد حسب الطبيب',
      analyticsEmpty: 'ستظهر الإحصائيات عند وجود مواعيد مؤكدة قادمة.',
      clinicWilaya: 'الولاية',
      clinicSlug: 'المعرّف',
      clinicTz: 'المنطقة الزمنية',
      rolesTitle: 'الصلاحيات الحالية',
      operatorNote:
        'حساب مشغل المنصة (Operator) لا يملك وصولًا تلقائيًا إلى ملفات المرضى أو البيانات السريرية.',
      pendingOpsNote:
        'لوحة اعتماد العيادات الجديدة على مستوى المنصة تندرج ضمن المرحلة M6 وليست مفعلة بعد في الخادم.',
    },
    fr: {
      navOverview: 'Vue d’ensemble',
      navQueue: 'File en direct',
      navOps: 'Équipe & Opérations',
      navSettings: 'Clinique',
      workspaceLabel: 'Espace de travail',
      confirmed: 'Rendez-vous confirmés',
      upcomingCount: 'À venir',
      upcomingTitle: 'Prochains rendez-vous',
      searchVisits: 'Rechercher par médecin ou salle...',
      noUpcoming: 'Aucun rendez-vous à venir',
      colTime: 'Heure',
      colDate: 'Date',
      colDoctor: 'Médecin',
      colRoom: 'Salle',
      analyticsTitle: 'Répartition des 8 prochains rendez-vous par médecin',
      analyticsEmpty: 'Les statistiques apparaîtront dès qu’un rendez-vous est confirmé.',
      clinicWilaya: 'Wilaya',
      clinicSlug: 'Identifiant',
      clinicTz: 'Fuseau horaire',
      rolesTitle: 'Rôles actifs',
      operatorNote:
        'Le compte opérateur n’a aucun accès par défaut aux dossiers patients ou notes cliniques.',
      pendingOpsNote:
        'L’approbation globale de nouvelles cliniques fait partie de M6 et n’est pas encore active côté API.',
    },
    en: {
      navOverview: 'Overview',
      navQueue: 'Live Queue',
      navOps: 'Team & Operations',
      navSettings: 'Clinic Profile',
      workspaceLabel: 'Workspace',
      confirmed: 'Confirmed visits',
      upcomingCount: 'Upcoming listed',
      upcomingTitle: 'Upcoming visits',
      searchVisits: 'Filter by doctor or room...',
      noUpcoming: 'No upcoming visits',
      colTime: 'Time',
      colDate: 'Date',
      colDoctor: 'Doctor',
      colRoom: 'Room',
      analyticsTitle: 'Next 8 appointments by doctor',
      analyticsEmpty: 'Analytics appear once confirmed upcoming appointments exist.',
      clinicWilaya: 'Wilaya',
      clinicSlug: 'Slug',
      clinicTz: 'Time zone',
      rolesTitle: 'Active roles',
      operatorNote:
        'Platform operators do not receive default access to private patient files or clinical records.',
      pendingOpsNote:
        'Platform-wide new clinic approval workflows belong to M6 and are not yet exposed by the API.',
    },
  }[locale];

  if (authLoading) {
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <Skeleton height={48} width="35%" />
        <Skeleton height={220} width="100%" />
      </div>
    );
  }

  if (!session) {
    return (
      <EmptyState
        icon={<Hospital size={26} />}
        title={t(locale, 'adminTitle')}
        description={t(locale, 'adminSignInRequired')}
        actions={
          <Link
            href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/admin`)}`}
            className="cf-btn cf-btn-primary"
          >
            {t(locale, 'navLogin')}
          </Link>
        }
      />
    );
  }

  if (session.memberships.length === 0) {
    return (
      <EmptyState
        icon={<Building2 size={26} />}
        title={t(locale, 'adminTitle')}
        description={
          session.isOperator ? copy.operatorNote : t(locale, 'adminDenied')
        }
        actions={
          <Link href={`/${locale}`} className="cf-btn cf-btn-secondary">
            {t(locale, 'navDirectory')}
          </Link>
        }
      />
    );
  }

  const activeMembership = session.memberships.find(
    (m) => m.clinicId === selectedClinicId,
  );
  const roles = activeMembership?.roles ?? [];

  const title = roles.includes('clinic_admin')
    ? { ar: 'إدارة العيادة', fr: 'Administration clinique', en: 'Clinic administration' }
    : roles.includes('secretary')
      ? { ar: 'الاستقبال', fr: 'Accueil de la clinique', en: 'Reception desk' }
      : { ar: 'مساحة الطبيب', fr: 'Espace médecin', en: 'Doctor workspace' };

  const sidebarItems = [
    {
      id: 'overview',
      label: copy.navOverview,
      icon: <LayoutDashboard size={18} />,
      active: section === 'overview',
      onClick: () => setSection('overview'),
    },
    {
      id: 'queue',
      label: copy.navQueue,
      icon: <Radio size={18} />,
      active: section === 'queue',
      onClick: () => setSection('queue'),
    },
    {
      id: 'operations',
      label: copy.navOps,
      icon: <SlidersHorizontal size={18} />,
      active: section === 'operations',
      onClick: () => setSection('operations'),
    },
    {
      id: 'care',
      label: {ar:'الرعاية والخدمات',fr:'Soins & services',en:'Care & services'}[locale],
      icon: <Activity size={18} />,
      active: section === 'care',
      onClick: () => setSection('care'),
    },
    {
      id: 'settings',
      label: copy.navSettings,
      icon: <Settings size={18} />,
      active: section === 'settings',
      onClick: () => setSection('settings'),
    },
  ];

  // Real upcoming breakdown by doctor (zero mock stats!)
  const upcomingRows = (overview?.upcoming ?? []).map((u, i) => ({
    id: `${u.start}-${i}`,
    ...u,
  }));

  const doctorCounts = new Map<string, number>();
  for (const row of upcomingRows) {
    doctorCounts.set(
      row.practitioner,
      (doctorCounts.get(row.practitioner) ?? 0) + 1,
    );
  }
  const doctorBreakdown = Array.from(doctorCounts.entries()).sort(
    (a, b) => b[1] - a[1],
  );
  const maxCount = Math.max(1, ...doctorBreakdown.map((d) => d[1]));

  const columns: Column<UpcomingVisit & { id: string }>[] = [
    {
      key: 'time',
      header: copy.colTime,
      render: (r) => (
        <span className="cf-badge cf-badge-teal" style={{ fontVariantNumeric: 'tabular-nums' }}>
          <bdi>
            {formatLocalTime(
              r.start,
              overview?.clinic.timeZone ?? 'Africa/Algiers',
            )}
          </bdi>
        </span>
      ),
    },
    {
      key: 'date',
      header: copy.colDate,
      render: (r) => (
        <bdi>
          {formatLocalDate(
            r.start,
            locale,
            overview?.clinic.timeZone ?? 'Africa/Algiers',
          )}
        </bdi>
      ),
    },
    {
      key: 'doctor',
      header: copy.colDoctor,
      render: (r) => (
        <strong>
          <bdi>{r.practitioner}</bdi>
        </strong>
      ),
    },
    {
      key: 'room',
      header: copy.colRoom,
      render: (r) => (
        <span className="cf-chip-room">
          <bdi>{r.room}</bdi>
        </span>
      ),
    },
  ];

  return (
    <div className="cf-workspace">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        items={sidebarItems}
        brandHref={`/${locale}`}
        sectionLabel={copy.workspaceLabel}
        footerSlot={
          !collapsed ? (
            <div style={{ display: 'grid', gap: 4 }}>
              <strong style={{ color: '#f8fafc', fontSize: 13 }}>
                <bdi>{session.user.displayName}</bdi>
              </strong>
              <span>{roles.join(' · ')}</span>
            </div>
          ) : undefined
        }
      />

      <div className="cf-workspace-body">
        <div className="cf-page-head">
          <div className="cf-page-head-left">
            <div className="cf-page-icon">
              <Hospital size={24} aria-hidden />
            </div>
            <div>
              <h1>{title[locale]}</h1>
              <p>
                <bdi>{session.user.displayName}</bdi>
                {overview && (
                  <>
                    {' '}
                    · <bdi>{overview.clinic.name}</bdi>
                  </>
                )}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {roles.includes('doctor')&&<Button variant="secondary" onClick={()=>setSection('care')}><Settings size={16} aria-hidden/>{{ar:'تعديل ملفي المهني',fr:'Modifier mon profil professionnel',en:'Edit professional profile'}[locale]}</Button>}
            {overview && (
              <StatusBadge
                status={overview.clinic.publicationStatus}
                label={
                  overview.clinic.publicationStatus === 'published'
                    ? t(locale, 'adminPublished')
                    : t(locale, 'adminUnpublished')
                }
              />
            )}
            {session.memberships.length > 1 &&
              session.memberships.map((m) => (
                <button
                  key={m.clinicId}
                  type="button"
                  onClick={() => setSelectedClinicId(m.clinicId)}
                  className={
                    selectedClinicId === m.clinicId
                      ? 'cf-btn cf-btn-primary cf-btn-sm'
                      : 'cf-btn cf-btn-secondary cf-btn-sm'
                  }
                >
                  <bdi>{m.clinicName}</bdi>
                </button>
              ))}
          </div>
        </div>

        <div className="cf-alert cf-alert-info">
          <Building2 size={16} aria-hidden style={{ flex: 'none' }} />
          <span>{t(locale, 'adminBoundaryNote')}</span>
        </div>

        {error && (
          <div role="alert" className="cf-alert cf-alert-error">
            {error}
          </div>
        )}

        {!overview && !error && (
          <div className="cf-stats-grid">
            <Skeleton height={116} />
            <Skeleton height={116} />
            <Skeleton height={116} />
            <Skeleton height={116} />
          </div>
        )}

        {overview?.clinic.id === selectedClinicId && (
          <>
            {section === 'overview' && (
              <>
                <div className="cf-stats-grid">
                  <StatCard
                    label={t(locale, 'adminPatientCount')}
                    value={overview.patientCount}
                    icon={<UsersRound size={18} />}
                    tone="teal"
                  />
                  <StatCard
                    label={copy.confirmed}
                    value={overview.confirmedAppointments}
                    icon={<CalendarCheck size={18} />}
                    tone="navy"
                  />
                  <StatCard
                    label={copy.upcomingCount}
                    value={overview.upcoming.length}
                    icon={<Activity size={18} />}
                    tone="blue"
                  />
                  <StatCard
                    label={copy.clinicWilaya}
                    value={getWilayaLabel(overview.clinic.wilaya, locale)}
                    sublabel={overview.clinic.commune}
                    icon={<MapPin size={18} />}
                  />
                </div>

                <div className="cf-chart-card">
                  <h2 style={{ fontSize: 16 }}>{copy.analyticsTitle}</h2>
                  {doctorBreakdown.length === 0 ? (
                    <p style={{ fontSize: 13.5, color: 'var(--cf-muted)' }}>
                      {copy.analyticsEmpty}
                    </p>
                  ) : (
                    <div style={{ display: 'grid', gap: 12 }}>
                      {doctorBreakdown.map(([doc, count], idx) => (
                        <div className="cf-bar-row" key={doc}>
                          <div className="cf-bar-meta">
                            <span>
                              <bdi>{doc}</bdi>
                            </span>
                            <strong>{count}</strong>
                          </div>
                          <div className="cf-bar-track">
                            <div
                              className={`cf-bar-fill${idx % 3 === 1 ? ' is-blue' : idx % 3 === 2 ? ' is-navy' : ''}`}
                              style={{ width: `${Math.round((count / maxCount) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ display: 'grid', gap: 12 }}>
                  <h2 style={{ fontSize: 18 }}>{copy.upcomingTitle}</h2>
                  <DataTable
                    rows={upcomingRows}
                    columns={columns}
                    searchPlaceholder={copy.searchVisits}
                    searchFilter={(r, q) =>
                      r.practitioner.toLowerCase().includes(q) ||
                      r.room.toLowerCase().includes(q)
                    }
                    emptyLabel={copy.noUpcoming}
                    pageSize={6}
                  />
                </div>
              </>
            )}

            {section === 'queue' && (
              <Queue
                key={selectedClinicId}
                locale={locale}
                clinic={selectedClinicId}
                roles={roles}
              />
            )}

            {section === 'operations' && (
              <Operations
                key={selectedClinicId}
                clinic={selectedClinicId}
                roles={roles}
                locale={locale}
                refresh={() => refresh((n) => n + 1)}
              />
            )}

            {section === 'care' && <StaffCare key={selectedClinicId} clinic={selectedClinicId} roles={roles} locale={locale} refresh={() => refresh(n => n+1)} />}
            {section === 'settings' && (
              <div className="cf-card" style={{ padding: 24, display: 'grid', gap: 16 }}>
                <h2 style={{ fontSize: 18 }}>{t(locale, 'adminClinicInfo')}</h2>
                <div style={{ display: 'grid', gap: 10, fontSize: 14 }}>
                  <div className="cf-summary-row">
                    <span>{t(locale, 'adminClinicInfo')}</span>
                    <strong><bdi>{overview.clinic.name}</bdi></strong>
                  </div>
                  <div className="cf-summary-row">
                    <span>{copy.clinicWilaya}</span>
                    <strong>
                      <bdi>{getWilayaLabel(overview.clinic.wilaya, locale)}</bdi>
                    </strong>
                  </div>
                  <div className="cf-summary-row">
                    <span>{copy.clinicSlug}</span>
                    <strong><bdi>{overview.clinic.slug}</bdi></strong>
                  </div>
                  <div className="cf-summary-row">
                    <span>{copy.clinicTz}</span>
                    <strong><bdi>{overview.clinic.timeZone}</bdi></strong>
                  </div>
                  <div className="cf-summary-row">
                    <span>{t(locale, 'adminPublication')}</span>
                    <StatusBadge
                      status={overview.clinic.publicationStatus}
                      label={
                        overview.clinic.publicationStatus === 'published'
                          ? t(locale, 'adminPublished')
                          : t(locale, 'adminUnpublished')
                      }
                    />
                  </div>
                  <div className="cf-summary-row">
                    <span>{copy.rolesTitle}</span>
                    <strong>{roles.join(', ')}</strong>
                  </div>
                </div>
                <div className="cf-alert cf-alert-warning">
                  <span>{copy.pendingOpsNote}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
