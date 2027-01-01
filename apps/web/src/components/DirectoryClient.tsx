'use client';

import { useRef, useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  HeartPulse,
  Lock,
  MapPin,
  QrCode,
  Radio,
  RotateCcw,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  getWilayaLabel,
  t,
  type DirectoryItem,
  type Locale,
} from '@cliniflow/contracts';
import { apiFetch } from '@/lib/api';
import {
  Button,
  DoctorCard,
  EmptyState,
  Skeleton,
  WilayaSelector,
} from './ui';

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
  const [byFee, setByFee] = useState(false);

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

  function applyQuery(
    nextWilaya: string,
    nextSpecialty: string,
    nextDate: string,
  ) {
    const qs = new URLSearchParams();
    if (nextWilaya) qs.set('wilaya', nextWilaya);
    if (nextSpecialty) qs.set('specialty', nextSpecialty);
    if (nextDate) qs.set('date', nextDate);
    router.push(`/${locale}${qs.toString() ? `?${qs.toString()}` : ''}`);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    applyQuery(wilaya, specialty, date);
  }

  function onReset() {
    setWilaya('');
    setSpecialty('');
    setDate('');
    router.push(`/${locale}`);
  }

  const copy = {
    ar: {
      eyebrow: 'منصة الرعاية الصحية في الجزائر · 69 ولاية',
      heroTitle: 'احجز موعدك الطبي',
      heroAccent: 'بكل وضوح وثقة',
      heroSub:
        'اكتشف العيادات المنشورة حسب الولاية والتخصص، قارن الرسوم والمواعيد الفعلية، واحصل على تذكرة QR فورية مع متابعة مباشرة للطابور.',
      heroPrimary: 'تصفح الأطباء',
      heroSecondary: 'إنشاء حساب مريض',
      trust1: '69 ولاية جزائرية',
      trust2: 'تأكيد فوري وآمن',
      trust3: 'تذكرة QR وطابور مباشر',
      quickLabel: 'وصول سريع:',
      specTitle: 'التخصصات الطبية',
      specSub: 'تصفية مباشرة للعيادات المنشورة حسب التخصص.',
      specView: 'عرض الأطباء',
      featuredTitle: 'الأطباء والعيادات المتاحة',
      featuredSub: 'بيانات حية من قاعدة بيانات المنصة المحلية.',
      resultsTitle: 'نتائج البحث',
      sort: 'الأقرب موعدًا',
      fee: 'الأقل سعرًا',
      clear: 'مسح الفلاتر',
      emptyWilaya: 'لا توجد عيادات منشورة في {wilaya} حاليًا',
      emptyWilayaBody:
        'يمكنك تصفح الولايات التي تضم عيادات منشورة الآن أو عرض جميع النتائج.',
      howTitle: 'كيف تعمل كليني فلو؟',
      howSub: 'ثلاث خطوات بسيطة من البحث حتى الدخول إلى غرفة الطبيب.',
      steps: [
        {
          n: '01',
          title: 'ابحث وقارن',
          body: 'اختر الولاية من بين 69 ولاية، وحدد التخصص والتاريخ لمقارنة الرسوم والأوقات المتاحة.',
        },
        {
          n: '02',
          title: 'احجز مرة واحدة',
          body: 'أكد موعدك بحسابك لتحصل فورًا على رقم تذكرة محفوظ ومعرّف ضد الحجز المزدوج.',
        },
        {
          n: '03',
          title: 'تسجيل وصول وطابور مباشر',
          body: 'أبرز تذكرة QR عند الاستقبال وتابع دورك على الشاشة أو من هاتفك حتى يتم النداء.',
        },
      ],
      benefitsTitle: 'مصممة للمرضى والعيادات المستقلة',
      benefitsSub: 'بنية أمنية واضحة وعزل كامل بين كل عيادة وأخرى.',
      benefits: [
        {
          title: 'حجز خالٍ من التعارض',
          body: 'معاملات قاعدة بيانات تمنع حجز نفس المقعد لمريضين أو تعارض جدول الطبيب بين عيادتين.',
        },
        {
          title: 'عزل تام بين العيادات',
          body: 'كل عيادة تدير مرضاها ومواعيدها بشكل مستقل تمامًا مع سياسات حماية على مستوى PostgreSQL.',
        },
        {
          title: 'تذاكر QR وطابور انتظار ذكي',
          body: 'تسجيل وصول سريع، حساب دقائق التأخر تلقائيًا، ولوحة نداء تلفازية متعددة اللغات.',
        },
        {
          title: 'واجهة عربية وفرنسية وإنجليزية',
          body: 'دعم كامل للاتجاه من اليمين لليسار (RTL) واليسار لليمين (LTR) بتوقيت الجزائر المحلي.',
        },
      ],
      faqTitle: 'الأسئلة الشائعة',
      faqs: [
        {
          q: 'هل البيانات المعروضة في هذه النسخة حقيقية؟',
          a: 'لا، هذه بيئة تطوير محلية تحتوي على بيانات تجريبية اصطناعية فقط لأغراض الاختبار والعرض.',
        },
        {
          q: 'هل تدعم المنصة الولايات الجزائرية المستحدثة؟',
          a: 'نعم، تضم القائمة المركزية جميع الولايات الـ 69 مع التمييز بين الولايات المعتمدة (01–58) والولايات المستحدثة (59–69).',
        },
        {
          q: 'ماذا يحدث إذا ألغيت موعدي؟',
          a: 'يُفتح المقعد فورًا لمريض آخر مع الاحتفاظ بسجل العملية ومنع الإلغاء المزدوج.',
        },
      ],
    },
    fr: {
      eyebrow: 'Plateforme santé en Algérie · 69 wilayas',
      heroTitle: 'Réservez votre consultation',
      heroAccent: 'en toute clarté',
      heroSub:
        'Découvrez les cliniques publiées par wilaya et spécialité, comparez les tarifs réels, et recevez un billet QR avec suivi de file en direct.',
      heroPrimary: 'Parcourir les médecins',
      heroSecondary: 'Créer un compte patient',
      trust1: '69 wilayas d’Algérie',
      trust2: 'Confirmation instantanée',
      trust3: 'Billet QR et file en direct',
      quickLabel: 'Accès rapide :',
      specTitle: 'Spécialités médicales',
      specSub: 'Filtrez directement les cliniques publiées par spécialité.',
      specView: 'Voir les médecins',
      featuredTitle: 'Médecins et cliniques disponibles',
      featuredSub: 'Données réelles issues de la base de données locale.',
      resultsTitle: 'Résultats de recherche',
      sort: 'Disponibilité la plus proche',
      fee: 'Tarif croissant',
      clear: 'Effacer les filtres',
      emptyWilaya: 'Aucune clinique publiée à {wilaya} pour le moment',
      emptyWilayaBody:
        'Parcourez les wilayas disposant de cliniques actives ou affichez tous les résultats.',
      howTitle: 'Comment fonctionne CliniFlow ?',
      howSub: 'Trois étapes simples de la recherche jusqu’à la consultation.',
      steps: [
        {
          n: '01',
          title: 'Recherchez et comparez',
          body: 'Choisissez parmi 69 wilayas, une spécialité et une date pour comparer tarifs et horaires.',
        },
        {
          n: '02',
          title: 'Réservez en une fois',
          body: 'Confirmez votre créneau et obtenez un numéro de ticket unique protégé contre les doublons.',
        },
        {
          n: '03',
          title: 'Accueil QR et file directe',
          body: 'Présentez votre QR à l’accueil et suivez l’appel en salle en temps réel.',
        },
      ],
      benefitsTitle: 'Conçue pour les patients et les cliniques indépendantes',
      benefitsSub: 'Sécurité stricte et isolation complète entre chaque établissement.',
      benefits: [
        {
          title: 'Réservation sans conflit',
          body: 'Transactions PostgreSQL garantissant l’unicité des créneaux et l’agenda multi-cliniques du praticien.',
        },
        {
          title: 'Isolation multi-cliniques',
          body: 'Chaque clinique gère ses dossiers de façon indépendante grâce aux politiques RLS.',
        },
        {
          title: 'Billets QR et salle d’attente',
          body: 'Arrivée horodatée, calcul du retard et écran TV multilingue avec synthèse vocale.',
        },
        {
          title: 'Arabe, Français et Anglais',
          body: 'Support complet RTL et LTR avec l’heure locale Africa/Algiers.',
        },
      ],
      faqTitle: 'Questions fréquentes',
      faqs: [
        {
          q: 'Les données affichées sont-elles réelles ?',
          a: 'Non, cet environnement local contient uniquement des données synthétiques de démonstration.',
        },
        {
          q: 'Les 69 wilayas d’Algérie sont-elles prises en charge ?',
          a: 'Oui, la liste centralisée distingue les 58 wilayas opérationnelles (01–58) des 11 nouvelles wilayas (59–69).',
        },
        {
          q: 'Que se passe-t-il en cas d’annulation ?',
          a: 'Le créneau est immédiatement libéré une seule fois et la traçabilité est conservée.',
        },
      ],
    },
    en: {
      eyebrow: 'Algeria healthcare platform · 69 wilayas',
      heroTitle: 'Book medical care',
      heroAccent: 'with clarity and speed',
      heroSub:
        'Discover published clinics by wilaya and specialty, compare real fees and availability, and check in smoothly with QR tickets and a live queue.',
      heroPrimary: 'Browse doctors',
      heroSecondary: 'Create patient account',
      trust1: '69 Algerian wilayas',
      trust2: 'Instant confirmed booking',
      trust3: 'QR ticket & live queue',
      quickLabel: 'Quick filters:',
      specTitle: 'Medical specialties',
      specSub: 'Filter published clinics directly by specialty.',
      specView: 'View doctors',
      featuredTitle: 'Available doctors & clinics',
      featuredSub: 'Live records loaded directly from the local database.',
      resultsTitle: 'Search results',
      sort: 'Earliest available',
      fee: 'Lowest fee',
      clear: 'Clear filters',
      emptyWilaya: 'No published clinics in {wilaya} yet',
      emptyWilayaBody:
        'Jump to wilayas with active clinics right now or view all available results.',
      howTitle: 'How CliniFlow works',
      howSub: 'Three clear steps from discovery to consultation room.',
      steps: [
        {
          n: '01',
          title: 'Search & compare',
          body: 'Pick from all 69 wilayas, specialty, and date to compare real fees and openings.',
        },
        {
          n: '02',
          title: 'Confirm once',
          body: 'Lock in your seat atomically and receive a persistent ticket number with idempotent protection.',
        },
        {
          n: '03',
          title: 'QR check-in & live queue',
          body: 'Present your QR ticket at reception and follow your position until called to the room.',
        },
      ],
      benefitsTitle: 'Built for patients and independent clinics',
      benefitsSub: 'Strict security boundaries with tenant isolation at the database layer.',
      benefits: [
        {
          title: 'Conflict-free scheduling',
          body: 'Transactional capacity checks and cross-clinic practitioner occupancy constraints prevent double booking.',
        },
        {
          title: 'Independent clinic workspaces',
          body: 'Every clinic manages its own records and staff under PostgreSQL Row Level Security.',
        },
        {
          title: 'QR check-in & waiting display',
          body: 'Fast arrival verification, automatic lateness tracking, and a paired multilingual TV display.',
        },
        {
          title: 'Arabic, French & English',
          body: 'First-class RTL and LTR layouts formatted for Africa/Algiers local time.',
        },
      ],
      faqTitle: 'Frequently asked questions',
      faqs: [
        {
          q: 'Are the doctors and clinics shown here real?',
          a: 'No. This local environment uses synthetic demo fixtures only — no real patient or provider records.',
        },
        {
          q: 'Are all 69 Algerian wilayas included?',
          a: 'Yes. The centralized dataset covers operational wilayas (01–58) and newly decreed wilayas (59–69).',
        },
        {
          q: 'What happens when I cancel a booking?',
          a: 'The seat reopens immediately once, with an audit record and protection against duplicate cancellations.',
        },
      ],
    },
  }[locale];

  const hasFilters = Boolean(
    searchParams.get('wilaya') ||
      searchParams.get('specialty') ||
      searchParams.get('date'),
  );
  const activeWilayas = data?.filters.wilayas ?? [];
  const [expanded, setExpanded] = useState(false);
  const labelKey = locale === 'ar' ? 'labelAr' : locale === 'fr' ? 'labelFr' : 'labelEn';
  const activeSpecialties = [...(data?.filters.specialties ?? [])]
    .sort((a,b)=>a[labelKey].localeCompare(b[labelKey],locale));
  const featured = ['cardiology','dentistry','pediatrics','dermatology'];
  const popular = featured.flatMap(code=>activeSpecialties.filter(s=>s.code===code));
  const cards = expanded || !popular.length ? activeSpecialties : popular;
  const selectedWilayaParam = searchParams.get('wilaya');
  const applied = searchParams.toString();

  const items = [...(data?.items ?? [])].sort((a, b) =>
    byFee
      ? a.minFeeCentimes - b.minFeeCentimes
      : (a.nextAvailableAt ?? 'Z').localeCompare(b.nextAvailableAt ?? 'Z'),
  );

  const benefitIcons = [ShieldCheck, Lock, QrCode, Radio];

  return (
    <div className="cf-landing">
      {!hasFilters && (
        <section className="cf-hero emerald-hero">
          <h1 className="cf-hero-title">{{ar:'ابحث عن طبيب واحجز موعدك الطبي',fr:'Trouvez et réservez votre consultation médicale',en:'Find and book your medical consultation'}[locale]}</h1>
          <p className="cf-hero-sub">{{ar:'قارن الأوقات المتاحة في العيادات واحجز موعدك عبر الإنترنت.',fr:'Comparez les disponibilités des cliniques et réservez votre créneau en ligne.',en:'Compare clinic availability and reserve your appointment online.'}[locale]}</p>
        </section>
      )}

      <section id="directory-search" className="cf-search-panel">
        <form onSubmit={onSubmit} className="cf-search-grid">
          <div className="cf-field">
            <label htmlFor="filter-wilaya" className="cf-label">
              <MapPin size={15} aria-hidden />
              <span>{t(locale, 'filterWilaya')}</span>
            </label>
            <WilayaSelector
              id="filter-wilaya"
              locale={locale}
              value={wilaya}
              activeWilayas={activeWilayas}
              onChange={setWilaya}
            />
          </div>

          <div className="cf-field">
            <label htmlFor="filter-specialty" className="cf-label">
              <Stethoscope size={15} aria-hidden />
              <span>{t(locale, 'filterSpecialty')}</span>
            </label>
            <select
              id="filter-specialty"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="cf-input cf-select"
            >
              <option value="">{t(locale, 'allSpecialties')}</option>
              {activeSpecialties.map((sp) => (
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

          <div className="cf-field">
            <label htmlFor="filter-date" className="cf-label">
              <CalendarDays size={15} aria-hidden />
              <span>{t(locale, 'filterDate')}</span>
            </label>
            <input
              id="filter-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="cf-input"
            />
          </div>

          <div className="cf-search-btns">
            <Button type="submit" size="md">
              <Search size={17} aria-hidden />
              <span>{{ar:'بحث',fr:'Rechercher',en:'Search'}[locale]}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={onReset}
              title={copy.clear}
              aria-label={copy.clear}
            >
              <RotateCcw size={16} aria-hidden />
            </Button>
          </div>
        </form>

        {(activeWilayas.length > 0 || activeSpecialties.length > 0) && (
          <details className="emerald-quick"><summary>{copy.quickLabel}</summary><div className="cf-quick-chips" role="group" aria-label={copy.quickLabel}>
            <span className="cf-quick-label">{copy.quickLabel}</span>
            {activeWilayas.map((w) => {
              const active =
                selectedWilayaParam?.toLowerCase() === w.toLowerCase();
              return (
                <button
                  key={`w-${w}`}
                  type="button"
                  aria-pressed={active}
                  className={`cf-chip-btn${active ? ' is-active' : ''}`}
                  onClick={() => {
                    const next = active ? '' : w;
                    setWilaya(next);
                    applyQuery(next, specialty, date);
                  }}
                >
                  <MapPin size={12} aria-hidden />
                  <bdi>{getWilayaLabel(w, locale)}</bdi>
                </button>
              );
            })}
            {popular.slice(0,5).concat(activeSpecialties.filter(sp=>sp.code===specialty && !featured.slice(0,5).includes(sp.code))).map((sp) => {
              const active = searchParams.get('specialty') === sp.code;
              return (
                <button
                  key={`sp-${sp.code}`}
                  type="button"
                  aria-pressed={active}
                  className={`cf-chip-btn${active ? ' is-active' : ''}`}
                  onClick={() => {
                    const next = active ? '' : sp.code;
                    setSpecialty(next);
                    applyQuery(wilaya, next, date);
                  }}
                >
                  <Stethoscope size={12} aria-hidden />
                  {locale === 'ar'
                    ? sp.labelAr
                    : locale === 'fr'
                      ? sp.labelFr
                      : sp.labelEn}
                </button>
              );
            })}
          </div></details>
        )}
      </section>

      {!hasFilters && activeSpecialties.length > 0 && (
        <section className="cf-section">
          <div className="cf-section-head">
            <div>
              <h2>{{ar:'التخصصات',fr:'Spécialités',en:'Specialties'}[locale]}</h2>
              
            </div>
            {popular.length > 0 && activeSpecialties.length > popular.length && (
              <button type="button" className="cf-btn cf-btn-secondary cf-btn-sm"
                aria-expanded={expanded} aria-controls="specialty-cards" onClick={()=>setExpanded(!expanded)}>
                {expanded ? {ar:'عرض أقل',fr:'Voir moins',en:'Show less'}[locale]
                  : {ar:'كل التخصصات',fr:'Toutes les spécialités',en:'All specialties'}[locale]+' ('+activeSpecialties.length+')'}
              </button>
            )}
          </div>
          <div id="specialty-cards" className="cf-spec-grid">
            {cards.map((sp) => {
              const label =
                locale === 'ar'
                  ? sp.labelAr
                  : locale === 'fr'
                    ? sp.labelFr
                    : sp.labelEn;
              const Icon = sp.code === 'cardiology' ? HeartPulse : Stethoscope;
              return (
                <button
                  key={sp.code}
                  type="button"
                  data-specialty={sp.code}
                  className={`cf-spec-card${specialty === sp.code ? ' is-active' : ''}`}
                  onClick={() => {
                    setSpecialty(sp.code);
                    applyQuery(wilaya, sp.code, date);
                  }}
                >
                  <span className="cf-spec-icon" aria-hidden="true">
                    <Icon size={22} />
                  </span>
                  <span>
                    <span className="cf-spec-title">{label}</span>
                    
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="cf-section">
        <div className="cf-section-head">
          <div>
            <h2 aria-live="polite">
              {hasFilters ? copy.resultsTitle : {ar:'الأطباء المتاحون',fr:'Médecins disponibles',en:'Available doctors'}[locale]}
              {!loading && data && (
                <span className="cf-count-pill">{items.length}</span>
              )}
            </h2>
            
          </div>
          {!loading && items.length > 0 && (
            <select
              className="cf-input cf-select"
              style={{ width: 'auto', minWidth: 190 }}
              aria-label={{ar:"ترتيب النتائج",fr:"Trier les résultats",en:"Sort results"}[locale]}
              value={byFee ? 'fee' : 'time'}
              onChange={(e) => setByFee(e.target.value === 'fee')}
            >
              <option value="time">{copy.sort}</option>
              <option value="fee">{copy.fee}</option>
            </select>
          )}
        </div>

        {loading && (
          <div className="cf-doc-list" role="status" aria-label={t(locale, 'loading')}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="cf-doc-card">
                <div className="cf-doc-person">
                  <Skeleton width={56} height={56} />
                  <div style={{ flex: 1, display: 'grid', gap: 8 }}>
                    <Skeleton height={18} width="70%" />
                    <Skeleton height={14} width="45%" />
                  </div>
                </div>
                <div style={{ display: 'grid', gap: 8 }}>
                  <Skeleton height={14} width="80%" />
                  <Skeleton height={14} width="65%" />
                </div>
                <div style={{ display: 'grid', gap: 8 }}>
                  <Skeleton height={16} width="55%" />
                  <Skeleton height={44} width="100%" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <div role="alert" className="cf-alert cf-alert-error" style={{ justifyContent: 'space-between' }}>
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={() => void loadDirectory()}>
              {t(locale, 'retry')}
            </Button>
          </div>
        )}

        {!loading && !error && data && items.length === 0 && (
          <EmptyState
            icon={<MapPin size={24} />}
            title={
              selectedWilayaParam
                ? copy.emptyWilaya.replace(
                    '{wilaya}',
                    getWilayaLabel(selectedWilayaParam, locale),
                  )
                : t(locale, 'noResultsTitle')
            }
            description={
              selectedWilayaParam
                ? copy.emptyWilayaBody
                : t(locale, 'noResultsBody')
            }
            actions={
              <>
                {activeWilayas.map((w) => (
                  <Button
                    key={w}
                    variant="secondary"
                    onClick={() => {
                      setWilaya(w);
                      applyQuery(w, specialty, date);
                    }}
                  >
                    <bdi>{getWilayaLabel(w, locale)}</bdi>
                  </Button>
                ))}
                <Button onClick={onReset}>{copy.clear}</Button>
              </>
            }
          />
        )}

        {!loading && !error && data && items.length > 0 && (
          <ul className="cf-doc-list">
            {items.map((item) => (
              <DoctorCard
                key={item.affiliationId}
                item={item}
                locale={locale}
                href={`/${locale}/affiliations/${item.affiliationId}${applied ? `?${applied}` : ''}`}
              />
            ))}
          </ul>
        )}
      </section>

      {!hasFilters && (
        <>
          <section className="cf-section">
            <div className="cf-section-head">
              <div>
                <h2>{{ar:'كيفية الحجز',fr:'Comment réserver',en:'How to book'}[locale]}</h2>
              </div>
            </div>
            <div className="cf-steps-grid">
              {copy.steps.map((step) => (
                <article key={step.n} className="cf-step-card">
                  <h3>{Number(step.n)}. {step.title}</h3>
                  <p>{step.body}</p>
                </article>
              ))}
            </div>
          </section>

          <details className="emerald-more"><summary>{copy.faqTitle}</summary>          <section className="cf-section">
            <div className="cf-section-head">
              <div>
                <h2>{copy.benefitsTitle}</h2>
                <p>{copy.benefitsSub}</p>
              </div>
            </div>
            <div className="cf-benefits-grid">
              {copy.benefits.map((b, idx) => {
                const Icon = benefitIcons[idx] ?? ShieldCheck;
                return (
                  <article key={b.title} className="cf-benefit-card">
                    <span className="cf-benefit-icon" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <div>
                      <h3>{b.title}</h3>
                      <p>{b.body}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="cf-section">
            <div className="cf-section-head">
              <h2>{copy.faqTitle}</h2>
            </div>
            <div className="cf-faq">
              {copy.faqs.map((f) => (
                <details key={f.q}>
                  <summary>
                    <span>{f.q}</span>
                    <ChevronDown size={18} aria-hidden />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </section>
</details>
        </>
      )}
    </div>
  );
}
