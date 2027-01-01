// Pure, deterministic-testable engine for the "Higher or Lower" Tech Prestige Quiz.
// Kept free of runtime relative imports so it runs cleanly under both
// `node --experimental-strip-types --test` and Next.js TypeScript compilation.

import type { CompanyState } from './types';

// Mirrors INDEX_SCALE / winProbability / isRanked in lib/company.ts.
const INDEX_SCALE = 120;

export function isQuizRanked(c: CompanyState): boolean {
  return c.games > 0;
}

export function quizWinProbability(eloA: number, eloB: number): number {
  return 1 / (1 + Math.pow(10, -(eloA - eloB) / INDEX_SCALE));
}

export type DifficultyBand = 'easy' | 'medium' | 'brutal';

export interface DifficultyConfig {
  band: DifficultyBand;
  label: 'Easy' | 'Medium' | 'Brutal';
  minGap: number;
  maxGap: number;
}

export const DIFFICULTY_CONFIGS: Record<DifficultyBand, DifficultyConfig> = {
  easy: { band: 'easy', label: 'Easy', minGap: 100, maxGap: 260 },
  medium: { band: 'medium', label: 'Medium', minGap: 45, maxGap: 130 },
  brutal: { band: 'brutal', label: 'Brutal', minGap: 10, maxGap: 65 },
};

export function getDifficultyForStreak(streak: number): DifficultyConfig {
  if (streak <= 1) return DIFFICULTY_CONFIGS.easy;
  if (streak <= 4) return DIFFICULTY_CONFIGS.medium;
  return DIFFICULTY_CONFIGS.brutal;
}

export type QuizTitleTier = 'intern' | 'observer' | 'recruiter' | 'staff' | 'oracle';

export interface QuizTitleInfo {
  tier: QuizTitleTier;
  title: string;
  minStreak: number;
}

export const QUIZ_TITLES: readonly QuizTitleInfo[] = [
  { tier: 'intern', title: 'Intern', minStreak: 0 },
  { tier: 'observer', title: 'Observer', minStreak: 2 },
  { tier: 'recruiter', title: 'Recruiter', minStreak: 5 },
  { tier: 'staff', title: 'Staff Calibrator', minStreak: 8 },
  { tier: 'oracle', title: 'Prestige Oracle', minStreak: 12 },
];

export function getQuizTitleInfo(streak: number): QuizTitleInfo {
  if (streak >= 12) return QUIZ_TITLES[4];
  if (streak >= 8) return QUIZ_TITLES[3];
  if (streak >= 5) return QUIZ_TITLES[2];
  if (streak >= 2) return QUIZ_TITLES[1];
  return QUIZ_TITLES[0];
}

export function getQuizTitle(streak: number): string {
  return getQuizTitleInfo(streak).title;
}

export const RECENT_ROUNDS_WINDOW = 10;

/**
 * Push a pair of company IDs onto the front of the recently-seen list
 * (most recent first), keeping at most `maxRounds * 2` unique IDs.
 */
export function pushRecentIds(
  recentIds: readonly string[],
  pair: readonly [string, string],
  maxRounds = RECENT_ROUNDS_WINDOW,
): string[] {
  const maxIds = Math.max(2, maxRounds * 2);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of [pair[0], pair[1], ...recentIds]) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= maxIds) break;
  }
  return out;
}

export function sharesSector(a: CompanyState, b: CompanyState): boolean {
  if (a.sectors.length === 0 || b.sectors.length === 0) return false;
  for (const s of a.sectors) {
    if (b.sectors.includes(s)) return true;
  }
  return false;
}

export function buildCompareSlug(aId: string, bId: string): string {
  return `${aId.trim()}-vs-${bId.trim()}`;
}

/**
 * Compute deterministic 1-based overall ranks among ranked companies
 * (descending Aura, tie-broken alphabetically by id).
 */
export function computeRankedOrder(
  companies: Record<string, CompanyState> | readonly CompanyState[],
): Record<string, number> {
  const list = Array.isArray(companies) ? companies : Object.values(companies);
  const ranked = list
    .filter(isQuizRanked)
    .slice()
    .sort((a, b) => b.elo - a.elo || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: Record<string, number> = {};
  ranked.forEach((c, i) => {
    out[c.id] = i + 1;
  });
  return out;
}

export interface PickQuizPairOptions {
  streak: number;
  /** Most-recent-first list of company IDs from the last 10 rounds. */
  recentIds?: readonly string[];
  /** When true, only pairs sharing >= 1 sector are eligible. */
  sameSectorOnly?: boolean;
  /** Optional deterministic RNG returning a float in [0, 1). */
  rng?: () => number;
}

interface CandidatePair {
  a: CompanyState;
  b: CompanyState;
  gap: number;
}

function buildValidPairs(
  companies: Record<string, CompanyState> | readonly CompanyState[],
  sameSectorOnly: boolean,
): CandidatePair[] {
  const list = Array.isArray(companies) ? companies : Object.values(companies);
  const ranked = list.filter(isQuizRanked);
  const pairs: CandidatePair[] = [];

  for (let i = 0; i < ranked.length; i++) {
    for (let j = i + 1; j < ranked.length; j++) {
      const a = ranked[i];
      const b = ranked[j];
      // Strictly exclude equal-Aura ties so every round has an unambiguous winner.
      if (a.elo === b.elo) continue;
      if (sameSectorOnly && !sharesSector(a, b)) continue;
      pairs.push({ a, b, gap: Math.abs(a.elo - b.elo) });
    }
  }
  return pairs;
}

export function countEligibleQuizPairs(
  companies: Record<string, CompanyState> | readonly CompanyState[],
  sameSectorOnly = false,
): number {
  return buildValidPairs(companies, sameSectorOnly).length;
}

function filterByFreshness(
  pairs: readonly CandidatePair[],
  recentIds: readonly string[],
): CandidatePair[] {
  if (recentIds.length === 0) return pairs.slice();

  // Try excluding the full 10-round window first, then gracefully step down
  // on small pools (e.g. 14-company mock fixture) so we never deadlock.
  const windows = [recentIds.length, 6, 2];
  for (const size of windows) {
    const excluded = new Set(recentIds.slice(0, size));
    const fresh = pairs.filter(p => !excluded.has(p.a.id) && !excluded.has(p.b.id));
    if (fresh.length > 0) return fresh;
  }

  // Last-resort: avoid repeating the exact previous matchup if another exists.
  if (recentIds.length >= 2) {
    const lastA = recentIds[0];
    const lastB = recentIds[1];
    const notExactLast = pairs.filter(
      p => !((p.a.id === lastA && p.b.id === lastB) || (p.a.id === lastB && p.b.id === lastA)),
    );
    if (notExactLast.length > 0) return notExactLast;
  }

  return pairs.slice();
}

function selectByDifficulty(
  pairs: readonly CandidatePair[],
  config: DifficultyConfig,
): CandidatePair[] {
  const inBand = pairs.filter(p => p.gap >= config.minGap && p.gap <= config.maxGap);
  if (inBand.length > 0) return inBand;

  const EPS = 1e-6;
  if (config.band === 'easy') {
    // Fallback: widest available Aura gap
    let maxGap = -Infinity;
    for (const p of pairs) if (p.gap > maxGap) maxGap = p.gap;
    return pairs.filter(p => p.gap >= maxGap - EPS);
  }

  if (config.band === 'brutal') {
    // Fallback: tightest available Aura gap (strictly > 0 since ties were removed)
    let minGap = Infinity;
    for (const p of pairs) if (p.gap < minGap) minGap = p.gap;
    return pairs.filter(p => p.gap <= minGap + EPS);
  }

  // Medium fallback: closest to [minGap, maxGap]
  const distToBand = (gap: number) =>
    gap < config.minGap ? config.minGap - gap : gap > config.maxGap ? gap - config.maxGap : 0;
  let bestDist = Infinity;
  for (const p of pairs) {
    const d = distToBand(p.gap);
    if (d < bestDist) bestDist = d;
  }
  return pairs.filter(p => distToBand(p.gap) <= bestDist + EPS);
}

/**
 * Pick the next unbiased Higher-or-Lower matchup.
 *
 * Guarantees:
 * - Only ranked companies (`isRanked(c)` / `games > 0`).
 * - Never emits equal-Aura ties (`a.elo !== b.elo`).
 * - Progressive difficulty band based on `streak` with safe fallbacks.
 * - Avoids companies from the last 10 rounds whenever possible.
 * - Randomizes left/right ordering so higher Aura is unbiased across sides.
 */
export function pickQuizPair(
  companies: Record<string, CompanyState> | readonly CompanyState[],
  options: PickQuizPairOptions,
): [CompanyState, CompanyState] | null {
  const { streak, recentIds = [], sameSectorOnly = false, rng = Math.random } = options;

  const validPairs = buildValidPairs(companies, sameSectorOnly);
  if (validPairs.length === 0) return null;

  const config = getDifficultyForStreak(streak);
  const freshPool = filterByFreshness(validPairs, recentIds);
  const candidates = selectByDifficulty(freshPool, config);

  const idx = Math.min(candidates.length - 1, Math.floor(rng() * candidates.length));
  const chosen = candidates[idx];

  // Unbiased side placement
  return rng() < 0.5 ? [chosen.a, chosen.b] : [chosen.b, chosen.a];
}

export interface QuizRoundResult {
  round: number;
  a: CompanyState;
  b: CompanyState;
  pickedId: string;
  winnerId: string;
  correct: boolean;
  band: DifficultyBand;
  eloGap: number;
  /** Rounded Bradley-Terry consensus percentage favoring company A (0..100). */
  pctA: number;
  /** Rounded Bradley-Terry consensus percentage favoring company B (100 - pctA). */
  pctB: number;
}

export function evaluateQuizPick(
  pair: readonly [CompanyState, CompanyState],
  pickedId: string,
  round: number,
  streakBefore: number,
): QuizRoundResult {
  const [a, b] = pair;
  const winnerId = a.elo > b.elo ? a.id : b.id;
  const correct = pickedId === winnerId;
  const pctA = Math.round(quizWinProbability(a.elo, b.elo) * 100);
  const pctB = 100 - pctA;

  return {
    round,
    a,
    b,
    pickedId,
    winnerId,
    correct,
    band: getDifficultyForStreak(streakBefore).band,
    eloGap: Math.round(Math.abs(a.elo - b.elo)),
    pctA,
    pctB,
  };
}

// ── localStorage persistence ─────────────────────────────────────────────

export const QUIZ_STATS_KEY = 'tierboard:quizStats';

export interface QuizStats {
  bestStreak: number;
  totalCorrect: number;
  totalPlayed: number;
  dailyBest: number;
  /** UTC date string YYYY-MM-DD */
  dailyDate: string;
}

export function getUtcDateKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function defaultQuizStats(today: string = getUtcDateKey()): QuizStats {
  return {
    bestStreak: 0,
    totalCorrect: 0,
    totalPlayed: 0,
    dailyBest: 0,
    dailyDate: today,
  };
}

function toSafeNonNegInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

export function loadQuizStats(
  storage?: Pick<Storage, 'getItem'> | null,
  now: Date = new Date(),
): QuizStats {
  const today = getUtcDateKey(now);
  const fallback = defaultQuizStats(today);

  try {
    const store = storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
    if (!store) return fallback;

    const raw = store.getItem(QUIZ_STATS_KEY);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const storedDate = typeof parsed.dailyDate === 'string' ? parsed.dailyDate : '';
    const isSameDay = storedDate === today;

    return {
      bestStreak: toSafeNonNegInt(parsed.bestStreak),
      totalCorrect: toSafeNonNegInt(parsed.totalCorrect),
      totalPlayed: toSafeNonNegInt(parsed.totalPlayed),
      dailyBest: isSameDay ? toSafeNonNegInt(parsed.dailyBest) : 0,
      dailyDate: today,
    };
  } catch {
    return fallback;
  }
}

export function saveQuizStats(
  stats: QuizStats,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const store = storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
    if (!store) return;
    store.setItem(QUIZ_STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage failures in SSR, private mode, or quota-exceeded contexts.
  }
}

export function recordQuizRoundStat(
  stats: QuizStats,
  correct: boolean,
  streakAfterPick: number,
  now: Date = new Date(),
): QuizStats {
  const today = getUtcDateKey(now);
  const baseDailyBest = stats.dailyDate === today ? stats.dailyBest : 0;
  const safeStreak = Math.max(0, Math.floor(streakAfterPick));

  return {
    bestStreak: Math.max(stats.bestStreak, safeStreak),
    totalCorrect: stats.totalCorrect + (correct ? 1 : 0),
    totalPlayed: stats.totalPlayed + 1,
    dailyBest: Math.max(baseDailyBest, safeStreak),
    dailyDate: today,
  };
}

// ── Share text formatter ─────────────────────────────────────────────────

export interface FormatQuizShareOptions {
  streak: number;
  bestStreak: number;
  rounds: readonly Pick<QuizRoundResult, 'correct'>[];
  sameSectorOnly?: boolean;
}

export function formatQuizShareText(options: FormatQuizShareOptions): string {
  const { streak, bestStreak, rounds, sameSectorOnly = false } = options;
  const title = getQuizTitle(streak);
  const trail = rounds.map(r => (r.correct ? '🟩' : '🟥')).join('');
  const modeTag = sameSectorOnly ? ' [Same-Sector]' : '';

  const lines = [
    `TierBoard Higher or Lower${modeTag} — Streak ${streak}`,
    `Title: ${title} · Best: ${bestStreak}`,
  ];
  if (trail.length > 0) {
    lines.push(trail);
  }
  lines.push('tierboard.xyz/quiz');
  return lines.join('\n');
}
