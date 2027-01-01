'use client';

import { useState, useEffect, useRef, useId } from 'react';
import { COHORTS } from '@/lib/data';
import type { CohortId } from '@/lib/types';

export function CohortPicker({ cohort }: { cohort: CohortId; setCohort: (c: CohortId) => void }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const menuId = useId();

  const selectedIndex = Math.max(0, COHORTS.findIndex(c => c.id === cohort));

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  function openMenu(initialIndex: number) {
    setActiveIndex(initialIndex);
    setOpen(true);
  }

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      openMenu(selectedIndex);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      openMenu(COHORTS.length - 1);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      closeMenu(true);
    }
  }

  function handleMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => (i + 1) % COHORTS.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => (i - 1 + COHORTS.length) % COHORTS.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(COHORTS.length - 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
    } else if (e.key === 'Tab') {
      setOpen(false);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
    }
  }

  const current = COHORTS.find(c => c.id === cohort);
  return (
    <div className="cohort-picker" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className="cohort-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => (open ? closeMenu(false) : openMenu(selectedIndex))}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="cohort-label">COHORT</span>
        <span className="cohort-value">{current?.label}</span>
        <span className="cohort-chev" aria-hidden="true">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Select cohort"
          className="cohort-menu"
          onKeyDown={handleMenuKeyDown}
        >
          {COHORTS.map((c, idx) => (
            <div
              key={c.id}
              ref={el => { itemRefs.current[idx] = el; }}
              role="menuitemradio"
              aria-checked={c.id === cohort}
              aria-disabled="true"
              tabIndex={idx === activeIndex ? 0 : -1}
              className={`cohort-opt cohort-opt--disabled ${c.id === cohort ? 'active' : ''}`}
            >
              <span>{c.label}</span>
              {c.id === cohort && <span className="cohort-check" aria-hidden="true">✓</span>}
            </div>
          ))}
          <div className="cohort-foot">Cohort breakdowns coming soon.</div>
        </div>
      )}
    </div>
  );
}
