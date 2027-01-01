'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  Plus,
  Settings,
} from 'lucide-react';
import Link from 'next/link';
import {
  getWilayaLabel,
  t,
  type BookingResponse,
  type Locale,
} from '@cliniflow/contracts';
import {
  apiFetch,
  ApiClientError,
  newIdempotencyKey,
  type SessionInfo,
} from '@/lib/api';
import { useAuth } from './AuthProvider';
import { PatientCare } from './Care';
import { MyQueue } from './Queue';
import { Ticket } from './Tickets';
import {
  AppointmentCard,
  Button,
  EmptyState,
  Input,
  Modal,
  Skeleton,
  WilayaSelector,
  useToast,
} from './ui';

export function VisitsClient({ locale }: { locale: Locale }) {
  const { session, loading: authLoading, offline, setSession } = useAuth();
  const { notify } = useToast();
  const [items, setItems] = useState<BookingResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'history'>('all');
  const [cancelTarget, setCancelTarget] = useState<BookingResponse | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [moveRequest,setMoveRequest]=useState<{id:string;sequence:number}>();

  // Profile modal state
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileWilaya, setProfileWilaya] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const copy = {
    ar: {
      welcome: 'مرحبًا،',
      newBooking: 'حجز موعد جديد',
      settings: 'إعدادات الحساب',
      statTotal: 'إجمالي المواعيد',
      statConfirmed: 'المؤكدة والقادمة',
      statActive: 'في الانتظار / النداء',
      statCanceled: 'الملغاة',
      tabAll: 'الكل',
      tabUpcoming: 'القادمة',
      tabHistory: 'السجل والملغاة',
      cancelTitle: 'تأكيد إلغاء الموعد',
      cancelDesc: 'سيُفتح هذا المقعد فورًا لمريض آخر ولا يمكن التراجع عن الإلغاء.',
      keepBtn: 'الاحتفاظ بالموعد',
      confirmCancelBtn: 'نعم، إلغاء الموعد',
      canceledOk: 'تم إلغاء الموعد وفتح المقعد بنجاح.',
      profileTitle: 'إعدادات الملف الشخصي',
      profileDesc: 'حدّث اسم العرض والولاية المفضلة (69 ولاية جزائرية).',
      profileName: 'الاسم الكامل',
      profileWilaya: 'الولاية المفضلة',
      saveProfile: 'حفظ التغييرات',
      profileSaved: 'تم تحديث بيانات حسابك.',
      close: 'إغلاق',
      preferredWilaya: 'الولاية:',
    },
    fr: {
      welcome: 'Bonjour,',
      newBooking: 'Nouveau rendez-vous',
      settings: 'Paramètres',
      statTotal: 'Total des visites',
      statConfirmed: 'Confirmées',
      statActive: 'En attente / appel',
      statCanceled: 'Annulées',
      tabAll: 'Toutes',
      tabUpcoming: 'À venir',
      tabHistory: 'Historique',
      cancelTitle: 'Confirmer l’annulation',
      cancelDesc: 'Ce créneau sera immédiatement libéré pour un autre patient.',
      keepBtn: 'Conserver',
      confirmCancelBtn: 'Oui, annuler',
      canceledOk: 'Rendez-vous annulé et créneau libéré.',
      profileTitle: 'Paramètres du profil',
      profileDesc: 'Mettez à jour votre nom et votre wilaya préférée (69 wilayas).',
      profileName: 'Nom complet',
      profileWilaya: 'Wilaya préférée',
      saveProfile: 'Enregistrer',
      profileSaved: 'Profil mis à jour.',
      close: 'Fermer',
      preferredWilaya: 'Wilaya :',
    },
    en: {
      welcome: 'Welcome,',
      newBooking: 'Book appointment',
      settings: 'Profile settings',
      statTotal: 'Total visits',
      statConfirmed: 'Confirmed',
      statActive: 'Waiting / active',
      statCanceled: 'Canceled',
      tabAll: 'All',
      tabUpcoming: 'Upcoming',
      tabHistory: 'History',
      cancelTitle: 'Confirm cancellation',
      cancelDesc: 'This seat will immediately reopen for another patient and cannot be undone.',
      keepBtn: 'Keep booking',
      confirmCancelBtn: 'Yes, cancel visit',
      canceledOk: 'Appointment canceled and slot reopened.',
      profileTitle: 'Profile settings',
      profileDesc: 'Update your display name and preferred Algerian wilaya (69 wilayas).',
      profileName: 'Full name',
      profileWilaya: 'Preferred wilaya',
      saveProfile: 'Save changes',
      profileSaved: 'Profile updated.',
      close: 'Close',
      preferredWilaya: 'Wilaya:',
    },
  }[locale];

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
    if (session) void loadVisits();
  }, [session, loadVisits]);

  useEffect(() => {
    if (!session) return;
    let live = true;
    const timer = setInterval(async () => {
      try {
        const result = await apiFetch<{ items: BookingResponse[] }>('/me/bookings');
        if (live) setItems(result.items);
      } catch {
        // Keep last state
      }
    }, 6000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [session]);

  async function confirmCancel() {
    if (!cancelTarget || !session || offline || canceling) return;
    setCanceling(true);
    setError(null);
    try {
      await apiFetch<BookingResponse>(`/me/bookings/${cancelTarget.id}/cancel`, {
        method: 'POST',
        csrfToken: session.csrfToken,
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({ revision: cancelTarget.revision }),
      });
      notify(copy.canceledOk, 'success');
      setCancelTarget(null);
      await loadVisits();
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? t(locale, 'errorGeneric')
          : t(locale, 'errorNetwork');
      setError(msg);
      notify(msg, 'error');
    } finally {
      setCanceling(false);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!session || savingProfile) return;
    setSavingProfile(true);
    try {
      const updated = await apiFetch<SessionInfo>('/sessions/current', {
        method: 'PATCH',
        csrfToken: session.csrfToken,
        body: JSON.stringify({
          displayName: profileName,
          preferredWilaya: profileWilaya || null,
        }),
      });
      setSession(updated);
      setProfileOpen(false);
      notify(copy.profileSaved, 'success');
    } catch {
      notify(t(locale, 'errorGeneric'), 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  function statusLabel(status: string): string {
    switch (status) {
      case 'confirmed': return t(locale, 'statusConfirmed');
      case 'canceled': return t(locale, 'statusCanceled');
      case 'waiting': return t(locale, 'statusWaiting');
      case 'called': return t(locale, 'statusCalled');
      case 'consulting': return t(locale, 'statusConsulting');
      case 'completed': return t(locale, 'statusCompleted');
      case 'no_show': return t(locale, 'statusNoShow');
      case 'moved': return t(locale, 'statusMoved');
      default: return status;
    }
  }

  if (authLoading) {
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <Skeleton height={48} width="40%" />
        <Skeleton height={160} width="100%" />
      </div>
    );
  }

  if (!session) {
    return (
      <EmptyState
        icon={<CalendarDays size={26} />}
        title={t(locale, 'visitsTitle')}
        description={t(locale, 'signInToBook')}
        actions={
          <>
            <Link
              href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/visits`)}`}
              className="cf-btn cf-btn-primary"
            >
              {t(locale, 'navLogin')}
            </Link>
            <Link href={`/${locale}/register`} className="cf-btn cf-btn-secondary">
              {{ ar: 'إنشاء حساب', fr: 'Créer un compte', en: 'Sign up' }[locale]}
            </Link>
          </>
        }
      />
    );
  }

  const filtered = items
    .filter((b) => {
      if (filter === 'upcoming') {
        return ['confirmed', 'waiting', 'called', 'consulting'].includes(b.status);
      }
      if (filter === 'history') {
        return ['completed', 'canceled', 'no_show', 'moved'].includes(b.status);
      }
      return true;
    })
    .sort(
      (a, b) =>
        Number(['confirmed', 'waiting', 'called', 'consulting'].includes(b.status)) -
        Number(['confirmed', 'waiting', 'called', 'consulting'].includes(a.status)),
    );

  const isUpcoming=(b:BookingResponse)=>['confirmed','waiting','called','consulting'].includes(b.status);
  const next=filtered.filter(isUpcoming).sort((a,b)=>a.start.localeCompare(b.start));
  const history=filtered.filter(b=>!isUpcoming(b)).sort((a,b)=>b.start.localeCompare(a.start));
  const stats=[[copy.statTotal,items.length],[copy.statConfirmed,items.filter(b=>b.status==='confirmed').length],[copy.statActive,items.filter(b=>['waiting','called','consulting'].includes(b.status)).length],[copy.statCanceled,items.filter(b=>b.status==='canceled').length]] as const;
  const labels={
    ar:{next:'المواعيد القادمة',history:'سجل الزيارات',move:'إعادة الجدولة',none:'لا توجد زيارات في هذا القسم.'},
    fr:{next:'Prochain rendez-vous',history:'Historique des visites',move:'Reprogrammer',none:'Aucune visite dans cette section.'},
    en:{next:'Upcoming appointments',history:'Visit history',move:'Reschedule',none:'No visits in this section.'},
  }[locale];
  function card(b:BookingResponse){
    return <AppointmentCard key={b.id} booking={b} locale={locale} statusLabel={statusLabel(b.status)}
      queueSlot={b.status==='waiting'?<MyQueue locale={locale} visit={b.id} refresh={loadVisits}/>:b.status==='confirmed'?<p className="emerald-checkin">{t(locale,'checkinInstructions')}</p>:undefined}
      ticketSlot={b.status==='confirmed'?<Ticket inline key={b.id+":"+b.revision} appointmentId={b.id} locale={locale}/>:undefined}
      actionsSlot={b.status==='confirmed'?<>
        <Button variant="secondary" size="sm" disabled={offline} onClick={()=>setMoveRequest(v=>({id:b.id,sequence:(v?.sequence??0)+1}))}>{labels.move}</Button>
        <Button variant="danger" size="sm" disabled={offline||b.paid} title={b.paid?{ar:"لإلغاء موعد مدفوع، تواصل مع العيادة.",fr:"Pour annuler un rendez-vous payé, contactez la clinique.",en:"Contact the clinic to cancel a paid appointment."}[locale]:undefined} onClick={()=>setCancelTarget(b)}>{t(locale,'cancelVisit')}</Button>
      </>:undefined}/>;
  }
  return (
    <div className="emerald-visits">
      <header className="cf-page-head">
        <div>
          <h1>{t(locale,'visitsTitle')}</h1>
          <p>{{ar:'إدارة مواعيدك ووصفاتك وأفراد عائلتك.',fr:'Gérez vos rendez-vous, ordonnances et proches.',en:'Manage your appointments, prescriptions and family.'}[locale]}</p>
          {session.user.preferredWilaya&&<p>{copy.preferredWilaya} <bdi>{getWilayaLabel(session.user.preferredWilaya,locale)}</bdi></p>}
        </div>
        <div className="emerald-visit-actions">
          <Button variant="secondary" onClick={()=>{
            setProfileName(session.user.displayName);setProfileWilaya(session.user.preferredWilaya??'');setProfileOpen(true);
          }}><Settings size={16} aria-hidden/>{copy.settings}</Button>
          <Link href={`/${locale}`} className="cf-btn cf-btn-primary"><Plus size={16} aria-hidden/>{copy.newBooking}</Link>
        </div>
      </header>
      {error&&<div role="alert" className="cf-alert cf-alert-error">{error}</div>}
      <div className="emerald-visit-columns">
        <div className="emerald-visit-list">
          <div className="cf-tabs" role="tablist" aria-label={t(locale,'visitsTitle')}>
          {([['all',copy.tabAll],['upcoming',copy.tabUpcoming],['history',copy.tabHistory]] as const).map(([id,label])=><button key={id} type="button" role="tab" aria-selected={filter===id} className={`cf-tab${filter===id?' is-active':''}`} onClick={()=>setFilter(id)}>{label}</button>)}
          </div>
          {loading&&items.length===0?<Skeleton height={220}/>:<>
            {filter!=='history'&&<section className="emerald-visit-section cf-card"><h2>{labels.next}</h2>{next.length?<ul className="emerald-appointment-list">{next.map(card)}</ul>:<p className="emerald-empty">{labels.none}</p>}</section>}
            {filter!=='upcoming'&&<section className="emerald-visit-section cf-card"><h2>{labels.history}</h2>{history.length?<ul className="emerald-appointment-list emerald-history-list">{history.map(card)}</ul>:<p className="emerald-empty">{labels.none}</p>}</section>}
            <details className="cf-card emerald-visit-stats"><summary>{{ar:'إحصائيات مواعيدي',fr:'Statistiques de mes visites',en:'Visit statistics'}[locale]}</summary><dl>{stats.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></details>
          </>}
        </div>
        <PatientCare locale={locale} refresh={loadVisits} moveRequest={moveRequest}/>
      </div>
      <Modal
        open={Boolean(cancelTarget)}
        title={copy.cancelTitle}
        description={copy.cancelDesc}
        onClose={() => setCancelTarget(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelTarget(null)}>
              {copy.keepBtn}
            </Button>
            <Button
              variant="danger"
              loading={canceling}
              onClick={() => void confirmCancel()}
            >
              {copy.confirmCancelBtn}
            </Button>
          </>
        }
      >
        {cancelTarget && (
          <p style={{ fontSize: 14 }}>
            <strong><bdi>{cancelTarget.ticketNumber}</bdi></strong> ·{' '}
            <bdi>{cancelTarget.doctorName}</bdi> ·{' '}
            <bdi>{cancelTarget.clinicName}</bdi>
          </p>
        )}
      </Modal>

      <Modal
        open={profileOpen}
        title={copy.profileTitle}
        description={copy.profileDesc}
        onClose={() => setProfileOpen(false)}
        size="sm"
      >
        <form onSubmit={saveProfile} style={{ display: 'grid', gap: 16 }}>
          <Input
            id="profile-name"
            label={copy.profileName}
            required
            minLength={2}
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
          />
          <div className="cf-field">
            <label htmlFor="profile-wilaya" className="cf-label">
              {copy.profileWilaya}
            </label>
            <WilayaSelector
              id="profile-wilaya"
              locale={locale}
              value={profileWilaya}
              allowAll={false}
              onChange={setProfileWilaya}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="secondary" onClick={() => setProfileOpen(false)}>
              {copy.close}
            </Button>
            <Button type="submit" loading={savingProfile}>
              {copy.saveProfile}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
