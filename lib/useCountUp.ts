'use client';

import { useEffect, useRef, useState } from 'react';

export interface UseCountUpOptions {
  /**
   * When provided, the initial `0 -> target` roll-up only plays once per user
   * (persisted in `localStorage` under this key, with an in-memory fallback for
   * SSR / restricted storage). Subsequent mounts or reloads snap immediately to
   * the initial non-zero `target`, while later incremental updates still tween.
   */
  onceKey?: string;
}

const seenKeysFallback = new Set<string>();

function hasSeenOnceKey(key: string): boolean {
  if (seenKeysFallback.has(key)) return true;
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function markOnceKeySeen(key: string): void {
  seenKeysFallback.add(key);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Ignore storage errors (private browsing / disabled storage); in-memory fallback handles the session.
  }
}

// Count a stat up to its value on mount, on the same easeInOutCubic the chart
// tweens its geometry with, so the two motions read as one system. Later value
// changes resume from wherever the counter currently sits.
export function useCountUp(target: number, ms = 700, options?: UseCountUpOptions): number {
  const onceKey = options?.onceKey;
  const startAtTarget = Boolean(onceKey && target > 0 && hasSeenOnceKey(onceKey));
  const [value, setValue] = useState(startAtTarget ? target : 0);
  const current = useRef(startAtTarget ? target : 0);
  const initialized = useRef(startAtTarget);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (onceKey && target > 0 && !initialized.current) {
        initialized.current = true;
        markOnceKeySeen(onceKey);
      }
      current.current = target;
      setValue(target);
      return;
    }

    if (onceKey && target > 0 && !initialized.current) {
      initialized.current = true;
      if (hasSeenOnceKey(onceKey)) {
        current.current = target;
        setValue(target);
        return;
      }
      markOnceKeySeen(onceKey);
    }

    const start = current.current;
    if (start === target) {
      setValue(target);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      current.current = start + (target - start) * e;
      setValue(current.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, onceKey]);

  return value;
}
