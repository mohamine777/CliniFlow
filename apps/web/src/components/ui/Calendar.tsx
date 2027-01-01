'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Locale } from '@cliniflow/contracts';

export function Calendar({
  locale,
  selectedDate,
  highlightedDates = [],
  onSelect,
}: {
  locale: Locale;
  selectedDate: string;
  highlightedDates?: string[];
  onSelect: (isoDate: string) => void;
}) {
  const seed = selectedDate || highlightedDates[0] || new Date().toISOString().slice(0, 10);
  const [cursor, setCursor] = useState(() => {
    const [y, m] = seed.split('-').map(Number);
    return new Date(Date.UTC(y || 2027, (m || 1) - 1, 1));
  });

  const highlighted = useMemo(() => new Set(highlightedDates), [highlightedDates]);

  const year = cursor.getUTCFullYear();
  const month = cursor.getUTCMonth();

  const monthLabel = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-DZ' : locale === 'fr' ? 'fr-FR' : 'en-US',
    { month: 'long', year: 'numeric', timeZone: 'UTC' },
  ).format(cursor);

  const weekdayLabels = useMemo(() => {
    const out: string[] = [];
    for (let i = 0; i < 7; i++) {
      // Start week on Sunday (standard in Algeria)
      const d = new Date(Date.UTC(2027, 0, 3 + i));
      out.push(
        new Intl.DateTimeFormat(
          locale === 'ar' ? 'ar-DZ' : locale === 'fr' ? 'fr-FR' : 'en-US',
          { weekday: 'narrow', timeZone: 'UTC' },
        ).format(d),
      );
    }
    return out;
  }, [locale]);

  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const cells: Array<string | null> = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(
      `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    );
  }

  return (
    <div className="cf-cal">
      <div className="cf-cal-head">
        <button
          type="button"
          className="cf-icon-btn"
          aria-label={{ar:"الشهر السابق",fr:"Mois précédent",en:"Previous month"}[locale]}
          onClick={() => setCursor(new Date(Date.UTC(year, month - 1, 1)))}
        >
          <ChevronLeft size={16} className="cf-flip-rtl" aria-hidden />
        </button>
        <strong className="cf-cal-title">{monthLabel}</strong>
        <button
          type="button"
          className="cf-icon-btn"
          aria-label={{ar:"الشهر التالي",fr:"Mois suivant",en:"Next month"}[locale]}
          onClick={() => setCursor(new Date(Date.UTC(year, month + 1, 1)))}
        >
          <ChevronRight size={16} className="cf-flip-rtl" aria-hidden />
        </button>
      </div>
      <div className="cf-cal-grid cf-cal-days" aria-hidden="true">
        {weekdayLabels.map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>
      <div className="cf-cal-grid">
        {cells.map((iso, idx) => {
          if (!iso) return <span key={`e-${idx}`} />;
          const isSelected = iso === selectedDate;
          const hasSlot = highlighted.has(iso);
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelect(iso)}
              aria-pressed={isSelected}
              className={`cf-cal-cell${isSelected ? ' is-selected' : ''}${hasSlot ? ' has-slot' : ''}`}
            >
              <span>{Number(iso.slice(-2))}</span>
              {hasSlot && <span className="cf-cal-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
