'use client';
import { useRef, useState } from 'react';
import { Check, ChevronDown, MapPin, Search, X } from 'lucide-react';
import {
  findWilaya,
  regionKey,
  t,
  WILAYAS,
  type Locale,
} from '@cliniflow/contracts';

export function WilayaPicker({
  locale,
  value,
  onChange,
}: {
  locale: Locale;
  value: string;
  onChange: (name: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const current = findWilaya(value);
  const key = regionKey(query);
  const matches = WILAYAS.filter(
    (w) =>
      !key ||
      w.code.startsWith(key) ||
      w.code === key.padStart(2, '0') ||
      [w.name, w.ar, ...w.aliases].some((v) => regionKey(v).includes(key)),
  );
  const ar = locale === 'ar';
  const title = {
    ar: 'اختر الولاية',
    fr: 'Choisir une wilaya',
    en: 'Choose a wilaya',
  }[locale];
  const prompt = {
    ar: 'ابحث بالاسم أو الرقم',
    fr: 'Nom ou numéro de wilaya',
    en: 'Search by name or number',
  }[locale];
  function choose(name: string) {
    onChange(name);
    dialog.current?.close();
  }
  return (
    <>
      <button
        className="regionTrigger"
        id="filter-wilaya"
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          dialog.current?.querySelector('input')?.focus();
        }}
      >
        {current && <b dir="ltr">{current.code}</b>}
        <span>
          {current
            ? ar
              ? current.ar
              : current.name
            : value || t(locale, 'allWilayas')}
        </span>
        <ChevronDown size={16} />
      </button>
      <dialog
        className="regionPanel"
        aria-labelledby="regionTitle"
        ref={dialog}
        onClose={() => setQuery('')}
      >
        <header>
          <MapPin size={22} />
          <h2 id="regionTitle">{title}</h2>
          <button
            type="button"
            aria-label={{ ar: 'إغلاق', fr: 'Fermer', en: 'Close' }[locale]}
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </header>
        <div className="regionQuery">
          <Search size={19} />
          <input
            type="search"
            aria-label={prompt}
            placeholder={prompt}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const exact =
                  findWilaya(query) ??
                  (matches.length === 1 ? matches[0] : undefined);
                if (exact) choose(exact.name);
              }
            }}
          />
          <output dir="ltr">
            {matches.length} / {WILAYAS.length}
          </output>
        </div>
        <div className="regionGrid" key={key}>
          {!key && (
            <button
              type="button"
              aria-pressed={!value}
              onClick={() => choose('')}
            >
              <MapPin size={18} />
              {t(locale, 'allWilayas')}
              {!value && <Check size={17} />}
            </button>
          )}
          {matches.map((w) => (
            <button
              type="button"
              key={w.code}
              aria-pressed={current === w}
              onClick={() => choose(w.name)}
            >
              <b dir="ltr">{w.code}</b>
              <span>
                {ar ? w.ar : w.name}
                <small dir={ar ? 'ltr' : 'rtl'}>{ar ? w.name : w.ar}</small>
              </span>
              {current === w && <Check size={17} />}
            </button>
          ))}
          {!matches.length && (
            <p>
              {
                {
                  ar: 'لم نجد هذه الولاية. جرّب اسمًا آخر أو رقمًا من 01 إلى 69.',
                  fr: 'Essayez un autre nom ou un numéro de 01 à 69.',
                  en: 'Try another name or a number from 01 to 69.',
                }[locale]
              }
            </p>
          )}
        </div>
      </dialog>
    </>
  );
}
