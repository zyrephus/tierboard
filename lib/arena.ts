// Pure arena mode registry, pool-scoped matchmaking, and session stats helpers.
// Zero React or DOM coupling so this module runs identically under Next.js and
// `node --experimental-strip-types --test`.

import type { CompanyState, Sector } from './types';
import type { Tier } from './tier';
import type { GauntletState } from './gauntlet';

export type ArenaCategory = 'featured' | 'sector';

export type CuratedArenaId = 'top-30' | 's-tier' | 'startups';

export interface ArenaMode {
  id: string;
  title: string;
  shortTitle: string;
  prompt: string;
  description: string;
  category: ArenaCategory;
  sectorId?: string;
  accentTint: string;
  accentFg: string;
}

export type Excludable = Iterable<string | null | undefined> | string | null | undefined;

export type VoteOutcomeKind = 'upset' | 'coinflip' | 'consensus';

export interface VoteOutcomeSummary {
  winnerProbability: number;
  winnerPct: number;
  isUpset: boolean;
  kind: VoteOutcomeKind;
}

export interface ArenaModeStats {
  votes: number;
  bestStreak: number;
}

export type ArenaStatsMap = Record<string, ArenaModeStats>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const ARENA_STATS_KEY = 'tierboard:arenaStats';
export const UPSET_THRESHOLD = 0.4;
export const MAX_VOTE_PENALTY = 60;
export const VOTE_PENALTY_SCALE = 8;

// Sector IDs promoted alongside the 3 curated modes on the hub's Featured tab.
export const FEATURED_SECTOR_IDS = ['ai', 'quant', 'bigtech'] as const;

const CURATED_MODES: readonly ArenaMode[] = [
  {
    id: 'top-30',
    title: 'Top 30 Showdown',
    shortTitle: 'Top 30',
    prompt: 'Which top-30 prestige leader would you rather work at?',
    description: 'Head-to-head gauntlet across the 30 highest-rated ranked companies on TierBoard.',
    category: 'featured',
    accentTint: 'oklch(0.95 0.04 290)',
    accentFg: 'oklch(0.4 0.15 290)',
  },
  {
    id: 's-tier',
    title: 'S-Tier Clash',
    shortTitle: 'S-Tier',
    prompt: 'Elite vs. elite — which S-Tier company takes the crown?',
    description: 'Only ranked S-Tier firms enter. No warmups, every matchup is a heavyweight fight.',
    category: 'featured',
    accentTint: 'oklch(0.95 0.05 35)',
    accentFg: 'oklch(0.45 0.16 25)',
  },
  {
    id: 'startups',
    title: 'Startups & Early',
    shortTitle: 'Startups',
    prompt: 'Which high-upside startup would you bet your career on?',
    description: 'Early-stage teams and breakout startups fighting for tomorrow’s prestige.',
    category: 'featured',
    accentTint: 'oklch(0.95 0.04 65)',
    accentFg: 'oklch(0.43 0.14 55)',
  },
];

const SECTOR_PROMPT_OVERRIDES: Record<string, { title?: string; prompt: string; description: string }> = {
  ai: {
    title: 'AI Lab Arena',
    prompt: 'Which frontier AI lab would you rather join?',
    description: 'Foundation model labs and applied AI research teams facing off.',
  },
  quant: {
    title: 'Quant Arena',
    prompt: 'Which quant firm would you rather join?',
    description: 'Market makers, prop trading desks, and algorithmic research firms.',
  },
  bigtech: {
    title: 'Big Tech Arena',
    prompt: 'Which Big Tech giant would you rather work at?',
    description: 'Hyperscalers and flagship engineering orgs at global scale.',
  },
  devtools: {
    title: 'Dev Tools Arena',
    prompt: 'Which developer tools team has the strongest craft?',
    description: 'Infrastructure, frameworks, and tools built by engineers for engineers.',
  },
  fintech: {
    title: 'Fintech Arena',
    prompt: 'Which fintech leader would you rather join?',
    description: 'Payments, modern banking, and financial infrastructure builders.',
  },
  defense: {
    title: 'Defense Arena',
    prompt: 'Which defense tech company leads the pack?',
    description: 'Aerospace, autonomy, and next-generation defense software.',
  },
  startup: {
    title: 'Startup Arena',
    prompt: 'Which startup would you rather join right now?',
    description: 'High-velocity startups tagged across the TierBoard index.',
  },
  unicorn: {
    title: 'Unicorn Arena',
    prompt: 'Which private unicorn has the most pull?',
    description: 'Billion-dollar private companies competing for top talent.',
  },
};

export function getCuratedArenaModes(): ArenaMode[] {
  return CURATED_MODES.map(mode => ({ ...mode }));
}

export function sectorToArenaMode(sector: Sector): ArenaMode {
  const override = SECTOR_PROMPT_OVERRIDES[sector.id];
  return {
    id: sector.id,
    title: override?.title ?? `${sector.label} Arena`,
    shortTitle: sector.label,
    prompt: override?.prompt ?? `Which ${sector.label} company would you rather work at?`,
    description: override?.description ?? `Focused gauntlet featuring ${sector.label} companies.`,
    category: 'sector',
    sectorId: sector.id,
    accentTint: sector.tint,
    accentFg: sector.fg,
  };
}

/**
 * Full registry: the 3 curated modes followed by every sector in `sectors`.
 */
export function getArenaModes(sectors: readonly Sector[]): ArenaMode[] {
  const curated = getCuratedArenaModes();
  const seen = new Set(curated.map(m => m.id));
  const sectorModes: ArenaMode[] = [];
  for (const sector of sectors) {
    if (seen.has(sector.id)) continue;
    seen.add(sector.id);
    sectorModes.push(sectorToArenaMode(sector));
  }
  return [...curated, ...sectorModes];
}

/**
 * Modes displayed on the hub's "Featured" tab: the 3 curated modes plus flagship sectors.
 */
export function getFeaturedArenaModes(sectors: readonly Sector[]): ArenaMode[] {
  const curated = getCuratedArenaModes();
  const sectorById = new Map(sectors.map(s => [s.id, s]));
  const promoted: ArenaMode[] = [];
  for (const id of FEATURED_SECTOR_IDS) {
    const sector = sectorById.get(id);
    if (sector) promoted.push(sectorToArenaMode(sector));
  }
  return [...curated, ...promoted];
}

export function findArenaMode(modeId: string, sectors: readonly Sector[]): ArenaMode | null {
  const normalized = modeId.trim().toLowerCase();
  if (!normalized) return null;
  return getArenaModes(sectors).find(m => m.id === normalized) ?? null;
}

function defaultTierFor(rank: number): Tier {
  if (rank <= 20) return 'S';
  if (rank <= 50) return 'A';
  if (rank <= 100) return 'B';
  if (rank <= 200) return 'C';
  return 'D';
}

function sortByAuraDesc(list: CompanyState[]): CompanyState[] {
  return [...list].sort((a, b) => {
    if (b.elo !== a.elo) return b.elo - a.elo;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Resolve the ordered company pool (sorted by Aura desc) for a given arena mode.
 * Pass `tierFor` from `lib/tier.ts` so S-Tier classification stays in lockstep with the board.
 */
export function getArenaPool(
  mode: ArenaMode,
  companies: Record<string, CompanyState>,
  tierForFn: (rank: number) => Tier = defaultTierFor,
): CompanyState[] {
  const all = Object.values(companies);
  if (all.length === 0) return [];

  if (mode.id === 'top-30') {
    const ranked = sortByAuraDesc(all.filter(c => c.games > 0));
    return ranked.slice(0, 30);
  }

  if (mode.id === 's-tier') {
    const ranked = sortByAuraDesc(all.filter(c => c.games > 0));
    return ranked.filter((_, index) => tierForFn(index + 1) === 'S');
  }

  if (mode.id === 'startups') {
    return sortByAuraDesc(
      all.filter(c => c.sectors.includes('startup') || c.stage === 'Early'),
    );
  }

  const sectorId = mode.sectorId ?? mode.id;
  return sortByAuraDesc(all.filter(c => c.sectors.includes(sectorId)));
}

function toExcludeSet(exclude: Excludable): Set<string> {
  if (exclude == null) return new Set();
  if (typeof exclude === 'string') return new Set([exclude]);
  const out = new Set<string>();
  for (const id of exclude) {
    if (id) out.add(id);
  }
  return out;
}

function dedupePool(pool: readonly CompanyState[]): CompanyState[] {
  const seen = new Set<string>();
  const unique: CompanyState[] = [];
  for (const c of pool) {
    if (!seen.has(c.id)) {
      seen.add(c.id);
      unique.push(c);
    }
  }
  return unique;
}

/**
 * Logarithmic, capped vote-count penalty matching `lib/store.ts` (`votePenalty`).
 * Boosts under-sampled companies without starving established ones.
 */
export function arenaVotePenalty(votes: number): number {
  return Math.min(MAX_VOTE_PENALTY, Math.log2(Math.max(0, votes) + 1) * VOTE_PENALTY_SCALE);
}

/**
 * Pick a fresh pair scoped strictly to `pool`.
 * - Returns `null` if `pool` has fewer than 2 distinct companies.
 * - Relaxes `exclude` if exclusions would leave fewer than 2 candidates (never strands the pool).
 * - Uses close-Aura + softened `arenaVotePenalty` weighting.
 */
export function pickArenaFreshPair(
  pool: readonly CompanyState[],
  exclude?: Excludable,
  rng: () => number = Math.random,
): [string, string] | null {
  const unique = dedupePool(pool);
  if (unique.length < 2) return null;

  const excludeSet = toExcludeSet(exclude);
  const filtered = unique.filter(c => !excludeSet.has(c.id));
  const candidates = filtered.length >= 2 ? filtered : unique;

  if (candidates.length === 2) {
    return rng() < 0.5
      ? [candidates[0].id, candidates[1].id]
      : [candidates[1].id, candidates[0].id];
  }

  let best: [string, string] | null = null;
  let bestScore = -Infinity;
  const n = candidates.length;

  for (let i = 0; i < 12; i++) {
    const idxA = Math.min(n - 1, Math.floor(rng() * n));
    const offset = 1 + Math.min(n - 2, Math.floor(rng() * (n - 1)));
    const idxB = (idxA + offset) % n;
    const ca = candidates[idxA];
    const cb = candidates[idxB];
    const diff = Math.abs(ca.elo - cb.elo);
    const undervote = -(arenaVotePenalty(ca.votes) + arenaVotePenalty(cb.votes));
    const score = -diff + undervote + rng() * 200;
    if (score > bestScore) {
      bestScore = score;
      best = [ca.id, cb.id];
    }
  }

  return best;
}

/**
 * Pick a challenger for an existing champion scoped strictly to `pool`.
 * - Returns `null` if `pool` has `< 2` companies or champion is not in `pool`.
 * - Never returns `championId`.
 * - Relaxes non-champion exclusions if all other pool members were excluded.
 */
export function pickArenaChallenger(
  championId: string,
  pool: readonly CompanyState[],
  exclude?: Excludable,
  rng: () => number = Math.random,
): string | null {
  const unique = dedupePool(pool);
  if (unique.length < 2) return null;

  const champion = unique.find(c => c.id === championId);
  if (!champion) return null;

  const others = unique.filter(c => c.id !== championId);
  if (others.length === 0) return null;

  const excludeSet = toExcludeSet(exclude);
  excludeSet.add(championId);

  const preferred = others.filter(c => !excludeSet.has(c.id));
  const candidates = preferred.length >= 1 ? preferred : others;

  if (candidates.length === 1) {
    return candidates[0].id;
  }

  let best: string | null = null;
  let bestScore = -Infinity;
  const n = candidates.length;

  for (let i = 0; i < 12; i++) {
    const idx = Math.min(n - 1, Math.floor(rng() * n));
    const c = candidates[idx];
    const diff = Math.abs(champion.elo - c.elo);
    const undervote = -arenaVotePenalty(c.votes);
    const score = -diff + undervote + rng() * 200;
    if (score > bestScore) {
      bestScore = score;
      best = c.id;
    }
  }

  return best;
}

/**
 * Classify a vote outcome from the winner's Bradley-Terry win probability
 * (`winProbability(winner.elo, loser.elo)` from `lib/company.ts`).
 */
export function evaluateVoteOutcome(winnerProbability: number): VoteOutcomeSummary {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(winnerProbability) ? winnerProbability : 0.5));
  const isUpset = clamped < UPSET_THRESHOLD;
  const kind: VoteOutcomeKind = isUpset ? 'upset' : clamped <= 0.6 ? 'coinflip' : 'consensus';
  return {
    winnerProbability: clamped,
    winnerPct: Math.round(clamped * 100),
    isUpset,
    kind,
  };
}

/**
 * Compute the streak achieved on this vote (including the retiring STREAK_CAPth win
 * where `advanceGauntlet` resets the live streak back to 0).
 */
export function computeAchievedStreak(current: GauntletState, winnerId: string): number {
  return current.championId === winnerId ? current.streak + 1 : 1;
}

function resolveDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readArenaStats(storage: StorageLike | null | undefined = undefined): ArenaStatsMap {
  const store = storage === undefined ? resolveDefaultStorage() : storage;
  if (!store) return {};
  try {
    const raw = store.getItem(ARENA_STATS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: ArenaStatsMap = {};
    for (const [modeId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const entry = value as Record<string, unknown>;
      const votes = typeof entry.votes === 'number' && Number.isFinite(entry.votes) && entry.votes >= 0
        ? Math.floor(entry.votes)
        : 0;
      const bestStreak = typeof entry.bestStreak === 'number' && Number.isFinite(entry.bestStreak) && entry.bestStreak >= 0
        ? Math.floor(entry.bestStreak)
        : 0;
      out[modeId] = { votes, bestStreak };
    }
    return out;
  } catch {
    return {};
  }
}

export function recordArenaVoteStat(
  modeId: string,
  achievedStreak: number,
  storage: StorageLike | null | undefined = undefined,
): ArenaStatsMap {
  const store = storage === undefined ? resolveDefaultStorage() : storage;
  const current = readArenaStats(store);
  const prev = current[modeId] ?? { votes: 0, bestStreak: 0 };
  const safeStreak = Number.isFinite(achievedStreak) && achievedStreak > 0 ? Math.floor(achievedStreak) : 0;
  const next: ArenaStatsMap = {
    ...current,
    [modeId]: {
      votes: prev.votes + 1,
      bestStreak: Math.max(prev.bestStreak, safeStreak),
    },
  };
  if (store) {
    try {
      store.setItem(ARENA_STATS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota / private mode storage errors.
    }
  }
  return next;
}

export function getArenaModeStats(stats: ArenaStatsMap, modeId: string): ArenaModeStats {
  return stats[modeId] ?? { votes: 0, bestStreak: 0 };
}

/**
 * Guard for global keyboard shortcuts so typing inside inputs/textareas/contentEditable
 * never fires arena picks or skips.
 */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  const tag = (el.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}
