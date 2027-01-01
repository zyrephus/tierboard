import type { CompanyState } from './types';

export const DAILY_STORAGE_KEY = 'tierboard:dailyState';
export const DAILY_EPOCH_UTC_MS = Date.UTC(2026, 0, 1);
export const CLOSE_ELO_THRESHOLD = 140;

const MS_PER_DAY = 86_400_000;
const MAX_STORED_DAYS = 60;

export interface DailyState {
  lastDayKey: string | null;
  lastPickId: string | null;
  streak: number;
  answeredDays: Record<string, string>;
}

export interface DailyShareParams {
  num: number;
  picked: { name: string };
  other: { name: string };
  modelPct: number;
  streak: number;
}

export function defaultDailyState(): DailyState {
  return {
    lastDayKey: null,
    lastPickId: null,
    streak: 0,
    answeredDays: {},
  };
}

/** Format a Date as `'YYYY-MM-DD'` in UTC. */
export function utcDayKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 1-indexed day number since `2026-01-01` UTC. */
export function dailyNumber(date: Date = new Date()): number {
  const dayStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const diffDays = Math.floor((dayStart - DAILY_EPOCH_UTC_MS) / MS_PER_DAY);
  return Math.max(1, diffDays + 1);
}

/** Milliseconds remaining until the next `00:00:00` UTC boundary. */
export function msUntilNextUtcMidnight(now: Date = new Date()): number {
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
  );
  return Math.max(0, nextMidnight - now.getTime());
}

/** Format a millisecond duration as `HH:MM:SS`. */
export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return [hours, minutes, seconds].map(n => String(n).padStart(2, '0')).join(':');
}

/** Deterministic 32-bit FNV-1a hash with avalanche mixing so consecutive days diverge cleanly. */
export function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Deterministically pick the UTC day's rivalry pair `[a, b]`.
 *
 * Uses ranked companies (`games > 0`), falling back to the full pool if fewer
 * than 2 companies are ranked. Prefers close-Aura rivals (`|a.elo - b.elo| <= 140`)
 * whenever at least one close pair exists so every day's matchup is competitive.
 */
export function pickDailyRivalry(
  companies: CompanyState[] | Record<string, CompanyState>,
  dayKey: string,
): [CompanyState, CompanyState] | null {
  const list = Array.isArray(companies) ? companies : Object.values(companies);
  if (list.length < 2) return null;

  const ranked = list.filter(c => c.games > 0);
  const pool = (ranked.length >= 2 ? ranked : list)
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const closePairs: [CompanyState, CompanyState][] = [];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      if (Math.abs(pool[i].elo - pool[j].elo) <= CLOSE_ELO_THRESHOLD) {
        closePairs.push([pool[i], pool[j]]);
      }
    }
  }

  const seed = hashStr(dayKey);

  if (closePairs.length > 0) {
    const [first, second] = closePairs[seed % closePairs.length];
    const flip = hashStr(`${dayKey}:side`) % 2 === 1;
    return flip ? [second, first] : [first, second];
  }

  const idxA = seed % pool.length;
  const idxB = (idxA + 1 + (hashStr(`${dayKey}:b`) % (pool.length - 1))) % pool.length;
  return [pool[idxA], pool[idxB]];
}

/** Return the UTC `'YYYY-MM-DD'` immediately preceding `dayKey`. */
export function previousUtcDayKey(dayKey: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const prevMs = Date.UTC(year, month, day) - MS_PER_DAY;
  return utcDayKey(new Date(prevMs));
}

export function loadDailyState(): DailyState {
  if (typeof window === 'undefined') return defaultDailyState();
  try {
    const raw = window.localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return defaultDailyState();
    const parsed = JSON.parse(raw) as Partial<DailyState> | null;
    if (!parsed || typeof parsed !== 'object') return defaultDailyState();

    const answeredDays: Record<string, string> = {};
    if (parsed.answeredDays && typeof parsed.answeredDays === 'object') {
      for (const [k, v] of Object.entries(parsed.answeredDays)) {
        if (typeof k === 'string' && typeof v === 'string') {
          answeredDays[k] = v;
        }
      }
    }

    return {
      lastDayKey: typeof parsed.lastDayKey === 'string' ? parsed.lastDayKey : null,
      lastPickId: typeof parsed.lastPickId === 'string' ? parsed.lastPickId : null,
      streak:
        typeof parsed.streak === 'number' && Number.isFinite(parsed.streak) && parsed.streak >= 0
          ? Math.floor(parsed.streak)
          : 0,
      answeredDays,
    };
  } catch {
    return defaultDailyState();
  }
}

export function saveDailyState(state: DailyState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Pure daily streak transition.
 * - Idempotent if `dayKey` was already answered.
 * - Increments streak if `prev.lastDayKey` was yesterday UTC.
 * - Resets streak to 1 on first vote or after a gap > 1 UTC day.
 */
export function updateDailyStreak(
  prev: DailyState,
  dayKey: string,
  pickId: string,
): DailyState {
  if (prev.lastDayKey === dayKey || Boolean(prev.answeredDays[dayKey])) {
    return prev;
  }

  const yesterday = previousUtcDayKey(dayKey);
  const consecutive = yesterday !== null && prev.lastDayKey === yesterday;
  const nextStreak = consecutive ? Math.max(1, prev.streak + 1) : 1;

  const mergedDays: Record<string, string> = {
    ...prev.answeredDays,
    [dayKey]: pickId,
  };
  const keys = Object.keys(mergedDays).sort();
  if (keys.length > MAX_STORED_DAYS) {
    const prune = keys.slice(0, keys.length - MAX_STORED_DAYS);
    for (const k of prune) delete mergedDays[k];
  }

  return {
    lastDayKey: dayKey,
    lastPickId: pickId,
    streak: nextStreak,
    answeredDays: mergedDays,
  };
}

/** Compact plain-text share snippet for X / Discord / Slack ending with `tierboard.xyz/daily`. */
export function formatDailyShareText({
  num,
  picked,
  other,
  modelPct,
  streak,
}: DailyShareParams): string {
  const pct = Math.max(0, Math.min(100, Math.round(modelPct)));
  const verdict = pct >= 50 ? `${pct}% model favorite` : `${pct}% hot take`;
  const streakText = streak > 1 ? ` · ${streak}-day streak` : '';
  return `TierBoard Daily #${num}\n${picked.name} > ${other.name} (${verdict}${streakText})\ntierboard.xyz/daily`;
}
