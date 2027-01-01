'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Logo } from '@/components/Logo';
import { isRanked } from '@/lib/company';
import type { CompanyState } from '@/lib/types';
import styles from './compare.module.css';

export interface ComparePickerProps {
  id: string;
  label: string;
  companies: CompanyState[];
  selectedId: string | null;
  excludeId?: string | null;
  onSelect: (id: string | null) => void;
  placeholder?: string;
}

const MAX_RESULTS = 8;

export function ComparePicker({
  id,
  label,
  companies,
  selectedId,
  excludeId = null,
  onSelect,
  placeholder = 'Search companies…',
}: ComparePickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => (selectedId ? companies.find(c => c.id === selectedId) ?? null : null),
    [companies, selectedId],
  );

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...companies].sort((a, b) => b.elo - a.elo || a.name.localeCompare(b.name));
    if (!q) return sorted.slice(0, MAX_RESULTS);
    return sorted
      .filter(
        c =>
          c.name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          (c.hqCity && c.hqCity.toLowerCase().includes(q)) ||
          c.tagline.toLowerCase().includes(q),
      )
      .slice(0, MAX_RESULTS);
  }, [companies, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const choose = (company: CompanyState) => {
    if (company.id === excludeId) return;
    onSelect(company.id);
    setQuery('');
    setOpen(false);
  };

  const clearSelection = () => {
    onSelect(null);
    setQuery('');
    setOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => (matches.length ? (i + 1) % matches.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => (matches.length ? (i - 1 + matches.length) % matches.length : 0));
    } else if (e.key === 'Enter') {
      const target = matches[activeIndex];
      if (target && target.id !== excludeId) {
        e.preventDefault();
        choose(target);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  };

  const listId = `${id}-listbox`;

  return (
    <div className={styles.picker} ref={rootRef}>
      <label className={styles.pickerLabel} htmlFor={id}>
        {label}
      </label>

      {selected ? (
        <div className={`${styles.pickerField} ${styles.pickerSelected}`}>
          <div className={styles.pickerSelectedInfo}>
            <Logo company={selected} size={24} />
            <span className={styles.pickerSelectedName}>{selected.name}</span>
            <span className={styles.pickerSelectedMeta}>
              {isRanked(selected) && selected.rank != null ? `#${selected.rank} · ` : ''}
              {Math.round(selected.elo)}
            </span>
          </div>
          <button
            type="button"
            className={styles.pickerClear}
            onClick={clearSelection}
            aria-label={`Clear ${label}`}
            title={`Change ${label}`}
          >
            ×
          </button>
        </div>
      ) : (
        <div className={styles.pickerField}>
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={label}
            className={styles.pickerInput}
            placeholder={placeholder}
            value={query}
            onFocus={() => setOpen(true)}
            onChange={e => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className={styles.pickerClear}
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label={`Clear ${label} search`}
            >
              ×
            </button>
          )}
        </div>
      )}

      {open && !selected && (
        <ul id={listId} role="listbox" aria-label={`${label} suggestions`} className={styles.pickerDropdown}>
          {matches.length === 0 ? (
            <li className={styles.pickerEmpty}>No companies matching &ldquo;{query}&rdquo;</li>
          ) : (
            matches.map((company, idx) => {
              const isExcluded = company.id === excludeId;
              const isActive = idx === activeIndex;
              return (
                <li key={company.id} role="option" aria-selected={isActive} aria-disabled={isExcluded}>
                  <button
                    type="button"
                    className={[
                      styles.pickerOption,
                      isActive && !isExcluded ? styles.pickerOptionActive : '',
                      isExcluded ? styles.pickerOptionDisabled : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    disabled={isExcluded}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => choose(company)}
                  >
                    <Logo company={company} size={22} />
                    <span className={styles.pickerOptionText}>
                      <span className={styles.pickerOptionName}>{company.name}</span>
                      <span className={styles.pickerOptionSub}>
                        {isExcluded
                          ? 'Already selected'
                          : company.hqCity ?? company.stage ?? company.id}
                      </span>
                    </span>
                    <span className={styles.pickerOptionStats}>
                      {isRanked(company) && company.rank != null && (
                        <span className={styles.pickerOptionRank}>#{company.rank}</span>
                      )}
                      <span>{Math.round(company.elo)}</span>
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
