'use client';

import { useState, useEffect, useRef, useMemo, useId } from 'react';
import type { Sector } from '@/lib/types';

interface Props {
  sectors: Sector[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}

export function SectorDropdown({ sectors, value, onChange, disabled = false }: Props) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  const sortedSectors = useMemo(
    () => [...sectors].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })),
    [sectors]
  );

  const options = useMemo(
    () => [{ id: 'all', label: 'All sectors' }, ...sortedSectors.map(s => ({ id: s.id, label: s.label }))],
    [sortedSectors]
  );

  const selectedIndex = useMemo(() => {
    const idx = options.findIndex(o => o.id === value);
    return idx >= 0 ? idx : 0;
  }, [options, value]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    if (!open) return;
    const el = optionRefs.current[activeIndex];
    if (el) {
      el.focus();
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  function openMenu(initialIndex: number) {
    if (disabled) return;
    setActiveIndex(initialIndex);
    setOpen(true);
  }

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function selectOption(id: string) {
    onChange(id);
    closeMenu(true);
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else {
        setActiveIndex(i => (i + 1) % options.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else {
        setActiveIndex(i => (i - 1 + options.length) % options.length);
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      openMenu(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      openMenu(options.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (open) {
        closeMenu(true);
      } else {
        openMenu(selectedIndex);
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      closeMenu(true);
    }
  }

  function handleMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => (i + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => (i - 1 + options.length) % options.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt) selectOption(opt.id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
    } else if (e.key === 'Tab') {
      setOpen(false);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const char = e.key.toLowerCase();
      const start = (activeIndex + 1) % options.length;
      for (let offset = 0; offset < options.length; offset++) {
        const idx = (start + offset) % options.length;
        if (options[idx].label.toLowerCase().startsWith(char)) {
          e.preventDefault();
          setActiveIndex(idx);
          break;
        }
      }
    }
  }

  const current = value === 'all' ? 'All sectors' : (sectors.find(s => s.id === value)?.label ?? 'All sectors');

  return (
    <div className="cohort-picker" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className="lb-suggest-btn"
        style={{ display: 'flex', alignItems: 'center', gap: 8 }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => (open ? closeMenu(false) : openMenu(selectedIndex))}
        onKeyDown={handleTriggerKeyDown}
        disabled={disabled}
      >
        <span>{current}</span>
        <span style={{ fontSize: 8, color: 'var(--text-dim)' }} aria-hidden="true">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div
          id={menuId}
          role="listbox"
          aria-label="Filter by sector"
          className="cohort-menu sector-menu"
          onKeyDown={handleMenuKeyDown}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.id === value;
            return (
              <button
                key={opt.id}
                ref={el => { optionRefs.current[idx] = el; }}
                type="button"
                role="option"
                aria-selected={isSelected}
                tabIndex={idx === activeIndex ? 0 : -1}
                className={`cohort-opt ${isSelected ? 'active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => selectOption(opt.id)}
              >
                <span>{opt.label}</span>
                {isSelected && <span className="cohort-check" aria-hidden="true">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
