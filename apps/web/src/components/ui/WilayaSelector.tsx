'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, MapPin, Search, X } from 'lucide-react';
import {
  ALGERIA_WILAYAS,
  findWilaya,
  t,
  type Locale,
  type Wilaya,
} from '@cliniflow/contracts';

export interface WilayaSelectorProps {
  id: string;
  locale: Locale;
  value: string;
  activeWilayas?: string[];
  onChange: (value: string) => void;
  allowAll?: boolean;
  placeholder?: string;
}

export function WilayaSelector({
  id,
  locale,
  value,
  activeWilayas = [],
  onChange,
  allowAll = true,
  placeholder,
}: WilayaSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const activeSet = useMemo(
    () =>
      new Set(
        activeWilayas.map((w) => (findWilaya(w)?.value ?? w).toLowerCase()),
      ),
    [activeWilayas],
  );

  const copy = {
    ar: {
      all: 'كل الولايات (69)',
      choose: 'اختر الولاية (01–69)',
      search: 'ابحث بالاسم العربي، الفرنسي أو الرقم...',
      withClinics: 'عيادات منشورة حاليًا',
      operational: 'الولايات المعتمدة (01–58)',
      newlyDecreed: 'الولايات المستحدثة (59–69)',
      newTag: 'جديدة',
      liveTag: 'نشطة',
      noMatch: 'لا توجد ولاية مطابقة لبحثك',
    },
    fr: {
      all: 'Toutes les wilayas (69)',
      choose: 'Choisir une wilaya (01–69)',
      search: 'Rechercher en arabe, français ou code...',
      withClinics: 'Cliniques publiées',
      operational: 'Wilayas opérationnelles (01–58)',
      newlyDecreed: 'Nouvelles wilayas (59–69)',
      newTag: 'Nouvelle',
      liveTag: 'Active',
      noMatch: 'Aucune wilaya correspondante',
    },
    en: {
      all: 'All wilayas (69)',
      choose: 'Select wilaya (01–69)',
      search: 'Search Arabic, French or code (01–69)...',
      withClinics: 'With published clinics',
      operational: 'Operational wilayas (01–58)',
      newlyDecreed: 'Newly decreed (59–69)',
      newTag: 'New',
      liveTag: 'Active',
      noMatch: 'No matching wilaya',
    },
  }[locale];

  const selectedWilaya = useMemo(
    () => (value ? findWilaya(value) : undefined),
    [value],
  );

  const filtered = useMemo(() => {
    const trimmed = query.trim();
    const q = trimmed.toLowerCase();
    if (!q) return [...ALGERIA_WILAYAS];
    return ALGERIA_WILAYAS.filter(
      (w) =>
        w.code.includes(q) ||
        w.ar.includes(trimmed) ||
        w.fr.toLowerCase().includes(q) ||
        w.en.toLowerCase().includes(q) ||
        w.value.toLowerCase().includes(q),
    );
  }, [query]);

  const activeMatches = useMemo(
    () => filtered.filter((w) => activeSet.has(w.value.toLowerCase())),
    [filtered, activeSet],
  );
  const operationalMatches = useMemo(
    () =>
      filtered.filter(
        (w) =>
          w.status === 'operational' && !activeSet.has(w.value.toLowerCase()),
      ),
    [filtered, activeSet],
  );
  const newMatches = useMemo(
    () =>
      filtered.filter(
        (w) => w.status === 'new' && !activeSet.has(w.value.toLowerCase()),
      ),
    [filtered, activeSet],
  );

  const flatOptions = useMemo(() => {
    const base: Array<Wilaya | null> =
      allowAll && !query.trim() ? [null] : [];
    return [...base, ...activeMatches, ...operationalMatches, ...newMatches];
  }, [allowAll, query, activeMatches, operationalMatches, newMatches]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  function selectValue(next: string) {
    onChange(next);
    setOpen(false);
  }

  function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatOptions.length ? (prev + 1) % flatOptions.length : 0,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatOptions.length
          ? (prev - 1 + flatOptions.length) % flatOptions.length
          : 0,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatOptions[activeIndex];
      if (target !== undefined) {
        selectValue(target === null ? '' : target.value);
      }
    }
  }

  const displayText = selectedWilaya
    ? `${selectedWilaya.code} · ${selectedWilaya[locale]}`
    : value || placeholder || (allowAll ? copy.all : copy.choose);

  const listboxId = `${id}-listbox`;

  function renderOption(w: Wilaya, isLive: boolean) {
    const selected =
      selectedWilaya?.value === w.value ||
      value.toLowerCase() === w.value.toLowerCase();
    const flatIdx = flatOptions.findIndex((o) => o?.code === w.code);
    const highlighted = flatIdx === activeIndex;
    return (
      <li key={w.code} role="option" aria-selected={selected}>
        <button
          type="button"
          className={`ws-option${selected ? ' is-selected' : ''}${highlighted ? ' is-highlighted' : ''}`}
          onMouseEnter={() => {
            if (flatIdx >= 0) setActiveIndex(flatIdx);
          }}
          onClick={() => selectValue(w.value)}
        >
          <span className="ws-code">
            <bdi>{w.code}</bdi>
          </span>
          <span className="ws-name">
            <bdi>{w[locale]}</bdi>
          </span>
          {w.status === 'new' && (
            <span className="ws-new-pill">{copy.newTag}</span>
          )}
          {isLive && (
            <span className="ws-live-pill">
              <span className="ws-dot" aria-hidden="true" />
              {copy.liveTag}
            </span>
          )}
          {selected && <Check size={15} className="ws-check" aria-hidden />}
        </button>
      </li>
    );
  }

  const hasMatches =
    activeMatches.length > 0 ||
    operationalMatches.length > 0 ||
    newMatches.length > 0;

  return (
    <div className="ws-root" ref={rootRef}>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={t(locale, 'filterWilaya')}
        onClick={() => setOpen((prev) => !prev)}
        className={`cf-input ws-trigger${open ? ' is-open' : ''}`}
      >
        <span className={`ws-value${!value ? ' is-placeholder' : ''}`}>
          <bdi>{displayText}</bdi>
        </span>
        <span className="ws-icons">
          {value && (
            <span
              role="button"
              tabIndex={0}
              aria-label={t(locale, 'resetFilters')}
              className="ws-clear"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onChange('');
                }
              }}
            >
              <X size={14} aria-hidden />
            </span>
          )}
          <ChevronDown
            size={16}
            aria-hidden
            className={`ws-chevron${open ? ' is-open' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div className="ws-popover">
          <div className="ws-search-wrap">
            <Search size={15} aria-hidden className="ws-search-icon" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKeyDown}
              placeholder={copy.search}
              className="ws-search"
              aria-label={copy.search}
            />
            {query && (
              <button
                type="button"
                className="ws-clear"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
              >
                <X size={14} aria-hidden />
              </button>
            )}
          </div>

          <ul
            id={listboxId}
            role="listbox"
            className="ws-list"
            aria-label={t(locale, 'filterWilaya')}
          >
            {allowAll && !query.trim() && (
              <li role="option" aria-selected={!value}>
                <button
                  type="button"
                  className={`ws-option${!value ? ' is-selected' : ''}${activeIndex === 0 ? ' is-highlighted' : ''}`}
                  onMouseEnter={() => setActiveIndex(0)}
                  onClick={() => selectValue('')}
                >
                  <MapPin size={15} aria-hidden className="ws-all-icon" />
                  <span className="ws-name">{copy.all}</span>
                  {!value && (
                    <Check size={15} className="ws-check" aria-hidden />
                  )}
                </button>
              </li>
            )}

            {activeMatches.length > 0 && (
              <>
                <li role="presentation" className="ws-group-label">
                  {copy.withClinics}
                </li>
                {activeMatches.map((w) => renderOption(w, true))}
              </>
            )}

            {operationalMatches.length > 0 && (
              <>
                <li role="presentation" className="ws-group-label">
                  {copy.operational}
                </li>
                {operationalMatches.map((w) => renderOption(w, false))}
              </>
            )}

            {newMatches.length > 0 && (
              <>
                <li role="presentation" className="ws-group-label">
                  {copy.newlyDecreed}
                </li>
                {newMatches.map((w) => renderOption(w, false))}
              </>
            )}

            {!hasMatches && (
              <li role="presentation" className="ws-empty">
                {copy.noMatch}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
