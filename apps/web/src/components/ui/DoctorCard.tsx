'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {
  ArrowRight,
  Building2,
  Clock3,
  Languages,
  MapPin,
} from 'lucide-react';
import {
  formatDzd,
  getWilayaLabel,
  t,
  type DirectoryItem,
  type Locale,
} from '@cliniflow/contracts';
import { apiFetch, formatLocalDate, formatLocalTime } from '@/lib/api';
import { Avatar } from '../Avatar';

export function DoctorCard({
  item,
  locale,
  href,
}: {
  item: DirectoryItem;
  locale: Locale;
  href: string;
}) {
  const [photo,setPhoto]=useState<string>("");
  useEffect(()=>{let live=true;setPhoto("");apiFetch<{photo?:string}>("/care/profile/"+item.affiliationId).then(p=>{if(live&&p.photo)setPhoto(p.photo)}).catch(()=>{/* Missing profile: use initials. */});return()=>{live=false}},[item.affiliationId]);
  const specialty =
    locale === 'ar'
      ? item.specialtyLabels.ar
      : locale === 'fr'
        ? item.specialtyLabels.fr
        : item.specialtyLabels.en;

  const cleanAddress = item.address.replace(
    new RegExp(`,\\s*${item.wilaya}$`, 'i'),
    '',
  );

  return (
    <li className="cf-doc-card">
      <div className="cf-doc-person">
        {photo?<img className="emerald-doctor-photo" src={photo} alt={item.doctorName} onError={()=>setPhoto("")}/>:<Avatar name={item.doctorName} specialty={item.specialtyCode} />}
        <div className="cf-doc-meta">
          <h3>
            <Link href={href}>
              <bdi>{item.doctorName}</bdi>
            </Link>
          </h3>
          <span
            className="cf-specialty-badge"
            data-specialty={item.specialtyCode}
          >
            {specialty}
          </span>
          <p className="cf-doc-lang">
            <Languages size={14} aria-hidden />
            <bdi dir="ltr">{item.languages.join(' · ').toUpperCase()}</bdi>
          </p>
        </div>
      </div>

      <div className="cf-doc-clinic">
        <p className="cf-doc-line">
          <Building2 size={16} aria-hidden />
          <strong>
            <bdi>{item.clinicName}</bdi>
          </strong>
        </p>
        <p className="cf-doc-line is-muted">
          <MapPin size={16} aria-hidden />
          <bdi>
            {cleanAddress} · {getWilayaLabel(item.wilaya, locale)}
          </bdi>
        </p>
        <div className="cf-doc-chips">
          <span className="cf-chip-fee">
            {t(locale, 'feeLabel')}:{' '}
            <strong>
              <bdi>{formatDzd(item.minFeeCentimes, locale)}</bdi>
            </strong>
          </span>
          {item.defaultRoom && (
            <span className="cf-chip-room">
              {t(locale, 'roomLabel')} <bdi>{item.defaultRoom}</bdi>
            </span>
          )}
        </div>
      </div>

      <div className="cf-doc-slot">
        {item.nextAvailableAt ? (
          <>
            <span className="cf-doc-slot-label">
              <Clock3 size={14} aria-hidden />
              {t(locale, 'nextAvailable')}
            </span>
            <strong className="cf-doc-slot-time">
              <bdi>
                {formatLocalDate(item.nextAvailableAt, locale, item.timeZone)} ·{' '}
                {formatLocalTime(item.nextAvailableAt, item.timeZone)}
              </bdi>
            </strong>
            <span className="cf-doc-seats">
              {t(locale, 'availableSeats', { count: item.availableCount })}
            </span>
          </>
        ) : (
          <span className="cf-doc-seats">{t(locale, 'noSlotsForDate')}</span>
        )}
        <Link href={href} className="cf-btn cf-btn-primary cf-btn-md cf-doc-cta">
          <span>{t(locale, 'viewTimes')}</span>
          <ArrowRight size={16} className="cf-flip-rtl" aria-hidden />
        </Link>
      </div>
    </li>
  );
}
