import type { ReactNode } from 'react';
import { Building2, CalendarDays, MapPin, UserRound } from 'lucide-react';
import {
  formatDzd,
  t,
  type BookingResponse,
  type Locale,
} from '@cliniflow/contracts';
import { formatLocalDate, formatLocalTime } from '@/lib/api';
import { StatusBadge } from './StatusBadge';

export function AppointmentCard({
  booking,
  locale,
  statusLabel,
  queueSlot,
  actionsSlot,
  ticketSlot,
}: {
  booking: BookingResponse;
  locale: Locale;
  statusLabel: string;
  queueSlot?: ReactNode;
  actionsSlot?: ReactNode;
  ticketSlot?: ReactNode;
}) {
  return (
    <li className="cf-appt-card" data-status={booking.status}>
      <div className="emerald-appointment-content"><div className="cf-appt-head">
        <div className="cf-appt-ticket">
          <span>{t(locale, 'ticketLabel')}</span>
          <strong>
            <bdi>{booking.ticketNumber}</bdi>
          </strong>
        </div>
        <StatusBadge status={booking.status} label={statusLabel} />
      </div>

      <div className="cf-appt-body">
        <h3>
          <bdi>{booking.doctorName}</bdi>
        </h3>
        {booking.patientName&&<p className="cf-doc-line is-muted"><UserRound size={15} aria-hidden/><bdi>{booking.patientName}</bdi></p>}
        <p className="cf-doc-line is-muted">
          <Building2 size={15} aria-hidden />
          <bdi>{booking.clinicName}</bdi>
        </p>
        <p className="cf-doc-line is-muted">
          <CalendarDays size={15} aria-hidden />
          <bdi>
            {formatLocalDate(booking.start, locale, booking.timeZone)} ·{' '}
            {formatLocalTime(booking.start, booking.timeZone)}
          </bdi>
        </p>
        <p className="cf-doc-line is-muted">
          <MapPin size={15} aria-hidden />
          <span>
            {t(locale, 'roomLabel')} <bdi>{booking.room}</bdi> ·{' '}
            <strong className="cf-appt-fee">
              <bdi>{formatDzd(booking.feeCentimes, locale)}</bdi>
            </strong>{booking.paid&&<> · {{ar:"مدفوع",fr:"Payé",en:"Paid"}[locale]}</>}
          </span>
        </p>
      </div>

      {queueSlot && <div className="cf-appt-queue">{queueSlot}</div>}
      {actionsSlot && <div className="cf-appt-actions">{actionsSlot}</div>}</div>
      {ticketSlot&&<aside className="emerald-ticket-box">{ticketSlot}</aside>}
    </li>
  );
}
