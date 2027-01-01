// Pure Bradley-Terry MM solver, recency decay, sequential Elo comparison,
// and deterministic order-stability test helpers.
// Self-contained and Node native TypeScript test compatible.

export const INDEX_SCALE = 120;
export const BASE_AURA = 1500;
export const DEFAULT_HALF_LIFE_DAYS = 30;
export const DEFAULT_RECENCY_FLOOR = 0.05;
export const RECENCY_FLOOR_DAYS = -DEFAULT_HALF_LIFE_DAYS * Math.log2(DEFAULT_RECENCY_FLOOR);

export interface SimTeam {
  id: string;
  name: string;
  code: string;
  color: string;
}

export interface SimMatch {
  winner: string;
  loser: string;
  weight?: number;
}

export interface BtSolveOptions {
  tolerance?: number;
  maxIter?: number;
  /** Bayesian virtual prior: `prior` wins + `prior` losses against a p=1 (1500 Aura) anchor. */
  prior?: number;
}

export interface BtIterationPoint {
  iteration: number;
  maxDelta: number;
  auras: Record<string, number>;
}

export interface BtSolveResult {
  strengths: Record<string, number>;
  auras: Record<string, number>;
  ranks: Record<string, number>;
  iterations: number;
  maxDelta: number;
  converged: boolean;
  history: BtIterationPoint[];
}

export interface SequentialEloResult {
  ratings: Record<string, number>;
  ranks: Record<string, number>;
}

export interface CompanyOrderSpread {
  id: string;
  btRank: number;
  eloBaseRank: number;
  eloMinRank: number;
  eloMaxRank: number;
  eloSpread: number;
  eloMinRating: number;
  eloMaxRating: number;
  trialEloRanks: number[];
}

export interface TrialRanking {
  trial: number;
  btRanks: Record<string, number>;
  eloRanks: Record<string, number>;
  eloRatings: Record<string, number>;
}

export interface OrderStabilityResult {
  seed: number;
  trials: number;
  btMaxRankDrift: number;
  eloMaxRankDrift: number;
  eloAvgRankDrift: number;
  eloSpreadByCompany: Record<string, CompanyOrderSpread>;
  trialRankings: TrialRanking[];
}

export type PresetKey = 'balanced' | 'cycle' | 'upset' | 'topHeavy';

export interface LeaguePreset {
  key: PresetKey;
  label: string;
  shortLabel: string;
  description: string;
  matches: SimMatch[];
}

export const SIM_TEAMS: SimTeam[] = [
  { id: 'apex', name: 'Apex', code: 'APX', color: 'oklch(0.50 0.18 290)' },
  { id: 'helios', name: 'Helios', code: 'HLS', color: 'oklch(0.52 0.16 250)' },
  { id: 'vektor', name: 'Vektor', code: 'VKT', color: 'oklch(0.52 0.15 155)' },
  { id: 'kestrel', name: 'Kestrel', code: 'KST', color: 'oklch(0.60 0.15 65)' },
  { id: 'monolith', name: 'Monolith', code: 'MNL', color: 'oklch(0.54 0.17 25)' },
  { id: 'drift', name: 'Drift', code: 'DRF', color: 'oklch(0.48 0.04 260)' },
];

/**
 * 30-day half-life exponential recency decay with a 0.05 floor:
 * w(ageDays) = max(floor, 2^(-max(0, ageDays) / halfLife))
 */
export function recencyWeight(
  ageDays: number,
  halfLife = DEFAULT_HALF_LIFE_DAYS,
  floor = DEFAULT_RECENCY_FLOOR,
): number {
  const clampedAge = Math.max(0, ageDays);
  return Math.max(floor, Math.pow(2, -clampedAge / halfLife));
}

/**
 * Convert latent Bradley-Terry strength `p` (geometric mean = 1) to TierBoard Aura.
 * Uses TierBoard's exact INDEX_SCALE = 120 (not chess /400).
 */
export function strengthToAura(p: number): number {
  return BASE_AURA + INDEX_SCALE * Math.log10(Math.max(p, 1e-12));
}

/**
 * Deterministic 1-based ranking from numeric scores.
 * Ties within `epsilon` break deterministically by original `ids` order.
 */
function scoresToRanks(ids: string[], scores: Record<string, number>, epsilon = 1e-6): Record<string, number> {
  const indexMap = new Map(ids.map((id, idx) => [id, idx]));
  const ordered = [...ids].sort((a, b) => {
    const diff = (scores[b] ?? 0) - (scores[a] ?? 0);
    if (Math.abs(diff) > epsilon) return diff;
    return (indexMap.get(a) ?? 0) - (indexMap.get(b) ?? 0);
  });
  const ranks: Record<string, number> = {};
  ordered.forEach((id, i) => {
    ranks[id] = i + 1;
  });
  return ranks;
}

/**
 * Bradley-Terry Minorization-Maximization (MM) global solver (Hunter 2004).
 * Anchors geometric mean of strengths `p` to 1.0 (Aura mean = 1500.0) and
 * applies a Bayesian virtual prior (`prior` win + `prior` loss vs a 1500-strength
 * anchor, default 0.5) so disconnected or undefeated teams remain finite.
 */
export function solveBradleyTerry(
  ids: string[],
  matches: SimMatch[],
  opts: BtSolveOptions = {},
): BtSolveResult {
  const tolerance = opts.tolerance ?? 1e-6;
  const maxIter = opts.maxIter ?? 500;
  const prior = opts.prior ?? 0.5;
  const n = ids.length;

  if (n === 0) {
    return {
      strengths: {},
      auras: {},
      ranks: {},
      iterations: 0,
      maxDelta: 0,
      converged: true,
      history: [],
    };
  }

  const idxOf = new Map<string, number>();
  ids.forEach((id, i) => idxOf.set(id, i));

  // Aggregate weighted wins and symmetric pairwise game counts.
  const wins = new Float64Array(n);
  const games = Array.from({ length: n }, () => new Float64Array(n));

  for (const m of matches) {
    const wi = idxOf.get(m.winner);
    const li = idxOf.get(m.loser);
    if (wi === undefined || li === undefined || wi === li) continue;
    const w = m.weight ?? 1;
    if (w <= 0) continue;
    wins[wi] += w;
    games[wi][li] += w;
    games[li][wi] += w;
  }

  // Initialize strengths p_i = 1.0 (Aura = 1500)
  const p = new Float64Array(n).fill(1);
  const nextP = new Float64Array(n);

  const snapshotAuras = (arr: Float64Array): Record<string, number> => {
    const out: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      out[ids[i]] = strengthToAura(arr[i]);
    }
    return out;
  };

  const history: BtIterationPoint[] = [
    { iteration: 0, maxDelta: 0, auras: snapshotAuras(p) },
  ];

  let iterations = 0;
  let maxDelta = 0;
  let converged = false;

  for (let iter = 1; iter <= maxIter; iter++) {
    iterations = iter;

    for (let i = 0; i < n; i++) {
      let denom = prior > 0 ? (2 * prior) / (p[i] + 1) : 0;
      const row = games[i];
      for (let j = 0; j < n; j++) {
        if (i === j || row[j] === 0) continue;
        denom += row[j] / (p[i] + p[j]);
      }
      const numer = wins[i] + prior;
      nextP[i] = denom > 0 ? numer / denom : 1;
    }

    // Re-anchor geometric mean of strengths to 1.0
    let sumLog = 0;
    for (let i = 0; i < n; i++) {
      sumLog += Math.log(Math.max(nextP[i], 1e-12));
    }
    const geoMean = Math.exp(sumLog / n);

    maxDelta = 0;
    for (let i = 0; i < n; i++) {
      const normalized = nextP[i] / geoMean;
      const absDiff = Math.abs(normalized - p[i]);
      const logDiff = Math.abs(Math.log(Math.max(normalized, 1e-12) / Math.max(p[i], 1e-12)));
      const d = Math.max(absDiff, logDiff);
      if (d > maxDelta) maxDelta = d;
      p[i] = normalized;
    }

    history.push({
      iteration: iter,
      maxDelta,
      auras: snapshotAuras(p),
    });

    if (maxDelta < tolerance) {
      converged = true;
      break;
    }
  }

  const strengths: Record<string, number> = {};
  const auras: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    strengths[ids[i]] = p[i];
    auras[ids[i]] = strengthToAura(p[i]);
  }
  const ranks = scoresToRanks(ids, auras, 1e-6);

  return {
    strengths,
    auras,
    ranks,
    iterations,
    maxDelta,
    converged,
    history,
  };
}

/**
 * Sequential Elo processor (default K = 32, standard 400-point logistic curve).
 * Processes matches strictly in input order, demonstrating path dependence.
 */
export function runSequentialElo(
  ids: string[],
  matches: SimMatch[],
  k = 32,
): SequentialEloResult {
  const ratings: Record<string, number> = {};
  for (const id of ids) {
    ratings[id] = BASE_AURA;
  }

  for (const m of matches) {
    if (!(m.winner in ratings) || !(m.loser in ratings) || m.winner === m.loser) continue;
    const w = m.weight ?? 1;
    if (w <= 0) continue;
    const rW = ratings[m.winner];
    const rL = ratings[m.loser];
    const expectedW = 1 / (1 + Math.pow(10, (rL - rW) / 400));
    const delta = k * w * (1 - expectedW);
    ratings[m.winner] = rW + delta;
    ratings[m.loser] = rL - delta;
  }

  const ranks = scoresToRanks(ids, ratings, 1e-9);
  return { ratings, ranks };
}

/** Deterministic Mulberry32 PRNG */
function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Feeds the exact same match log in `trials` deterministically shuffled orders
 * into both global Bradley-Terry MM and sequential Elo (K = 32), quantifying
 * rank churn for each company.
 */
export function compareOrderStability(
  ids: string[],
  matches: SimMatch[],
  trials = 20,
  seed = 42,
): OrderStabilityResult {
  const rng = createMulberry32(seed);
  const baseBt = solveBradleyTerry(ids, matches);
  const baseElo = runSequentialElo(ids, matches, 32);

  const btMin: Record<string, number> = {};
  const btMax: Record<string, number> = {};
  const eloMin: Record<string, number> = {};
  const eloMax: Record<string, number> = {};
  const eloMinRating: Record<string, number> = {};
  const eloMaxRating: Record<string, number> = {};
  const trialEloRanksMap: Record<string, number[]> = {};

  for (const id of ids) {
    btMin[id] = baseBt.ranks[id];
    btMax[id] = baseBt.ranks[id];
    eloMin[id] = baseElo.ranks[id];
    eloMax[id] = baseElo.ranks[id];
    eloMinRating[id] = baseElo.ratings[id];
    eloMaxRating[id] = baseElo.ratings[id];
    trialEloRanksMap[id] = [];
  }

  const trialRankings: TrialRanking[] = [];

  for (let t = 0; t < trials; t++) {
    const shuffled = shuffleWithRng(matches, rng);
    const bt = solveBradleyTerry(ids, shuffled);
    const elo = runSequentialElo(ids, shuffled, 32);

    trialRankings.push({
      trial: t + 1,
      btRanks: bt.ranks,
      eloRanks: elo.ranks,
      eloRatings: elo.ratings,
    });

    for (const id of ids) {
      const bRank = bt.ranks[id];
      const eRank = elo.ranks[id];
      const eRating = elo.ratings[id];

      if (bRank < btMin[id]) btMin[id] = bRank;
      if (bRank > btMax[id]) btMax[id] = bRank;

      if (eRank < eloMin[id]) eloMin[id] = eRank;
      if (eRank > eloMax[id]) eloMax[id] = eRank;

      if (eRating < eloMinRating[id]) eloMinRating[id] = eRating;
      if (eRating > eloMaxRating[id]) eloMaxRating[id] = eRating;

      trialEloRanksMap[id].push(eRank);
    }
  }

  let btMaxRankDrift = 0;
  let eloMaxRankDrift = 0;
  let eloSpreadSum = 0;
  const eloSpreadByCompany: Record<string, CompanyOrderSpread> = {};

  for (const id of ids) {
    const btSpread = btMax[id] - btMin[id];
    const eloSpread = eloMax[id] - eloMin[id];
    if (btSpread > btMaxRankDrift) btMaxRankDrift = btSpread;
    if (eloSpread > eloMaxRankDrift) eloMaxRankDrift = eloSpread;
    eloSpreadSum += eloSpread;

    eloSpreadByCompany[id] = {
      id,
      btRank: baseBt.ranks[id],
      eloBaseRank: baseElo.ranks[id],
      eloMinRank: eloMin[id],
      eloMaxRank: eloMax[id],
      eloSpread,
      eloMinRating: eloMinRating[id],
      eloMaxRating: eloMaxRating[id],
      trialEloRanks: trialEloRanksMap[id],
    };
  }

  const eloAvgRankDrift = ids.length > 0 ? eloSpreadSum / ids.length : 0;

  return {
    seed,
    trials,
    btMaxRankDrift,
    eloMaxRankDrift,
    eloAvgRankDrift,
    eloSpreadByCompany,
    trialRankings,
  };
}

/**
 * Converts a win probability in (0, 1) into a crisp odds ratio string,
 * e.g. `3.4 : 1`, `1 : 1.0`, or `1 : 2.8`.
 */
export function impliedOdds(prob: number): string {
  const clamped = Math.min(0.999, Math.max(0.001, prob));
  if (Math.abs(clamped - 0.5) < 0.0005) {
    return '1 : 1.0';
  }
  if (clamped > 0.5) {
    const ratio = clamped / (1 - clamped);
    const formatted = ratio >= 100 ? String(Math.round(ratio)) : ratio.toFixed(1);
    return `${formatted} : 1`;
  }
  const ratio = (1 - clamped) / clamped;
  const formatted = ratio >= 100 ? String(Math.round(ratio)) : ratio.toFixed(1);
  return `1 : ${formatted}`;
}

/** Expand compact [winner, loser, count] tuples into individual match records. */
function expandMatches(entries: [string, string, number][]): SimMatch[] {
  const out: SimMatch[] = [];
  for (const [winner, loser, count] of entries) {
    for (let i = 0; i < count; i++) {
      out.push({ winner, loser, weight: 1 });
    }
  }
  return out;
}

/** Build a dense map `matrix[winner][loser] = winCount` for editing in UI. */
export function matchesToMatrix(
  ids: string[],
  matches: SimMatch[],
): Record<string, Record<string, number>> {
  const matrix: Record<string, Record<string, number>> = {};
  for (const r of ids) {
    matrix[r] = {};
    for (const c of ids) {
      matrix[r][c] = 0;
    }
  }
  for (const m of matches) {
    if (m.winner === m.loser) continue;
    if (matrix[m.winner] && m.loser in matrix[m.winner]) {
      matrix[m.winner][m.loser] += m.weight ?? 1;
    }
  }
  return matrix;
}

/** Flatten a win-count matrix back into an ordered `SimMatch[]` list. */
export function matrixToMatches(
  ids: string[],
  matrix: Record<string, Record<string, number>>,
): SimMatch[] {
  const matches: SimMatch[] = [];
  for (const winner of ids) {
    for (const loser of ids) {
      if (winner === loser) continue;
      const count = Math.max(0, Math.round(matrix[winner]?.[loser] ?? 0));
      for (let i = 0; i < count; i++) {
        matches.push({ winner, loser, weight: 1 });
      }
    }
  }
  return matches;
}

export const LEAGUE_PRESETS: Record<PresetKey, LeaguePreset> = {
  balanced: {
    key: 'balanced',
    label: 'Balanced',
    shortLabel: 'Balanced',
    description: 'Realistic 6-company ladder with competitive mid-table back-and-forth matchups.',
    matches: expandMatches([
      ['apex', 'helios', 3], ['helios', 'apex', 2],
      ['apex', 'vektor', 3], ['vektor', 'apex', 1],
      ['apex', 'kestrel', 4], ['kestrel', 'apex', 1],
      ['apex', 'monolith', 4],
      ['apex', 'drift', 5],
      ['helios', 'vektor', 3], ['vektor', 'helios', 2],
      ['helios', 'kestrel', 3], ['kestrel', 'helios', 1],
      ['helios', 'monolith', 3], ['monolith', 'helios', 1],
      ['helios', 'drift', 4], ['drift', 'helios', 1],
      ['vektor', 'kestrel', 3], ['kestrel', 'vektor', 2],
      ['vektor', 'monolith', 3], ['monolith', 'vektor', 1],
      ['vektor', 'drift', 3], ['drift', 'vektor', 1],
      ['kestrel', 'monolith', 3], ['monolith', 'kestrel', 2],
      ['kestrel', 'drift', 3], ['drift', 'kestrel', 1],
      ['monolith', 'drift', 3], ['drift', 'monolith', 2],
    ]),
  },
  cycle: {
    key: 'cycle',
    label: 'Rock-Paper-Scissors Cycle',
    shortLabel: 'RPS Cycle',
    description: 'Perfectly symmetric 6-team directed cycle — identical global strength despite endless sequential Elo churn.',
    matches: expandMatches([
      ['apex', 'helios', 3],
      ['helios', 'vektor', 3],
      ['vektor', 'kestrel', 3],
      ['kestrel', 'monolith', 3],
      ['monolith', 'drift', 3],
      ['drift', 'apex', 3],
      ['apex', 'vektor', 2],
      ['vektor', 'monolith', 2],
      ['monolith', 'apex', 2],
      ['helios', 'kestrel', 2],
      ['kestrel', 'drift', 2],
      ['drift', 'helios', 2],
    ]),
  },
  upset: {
    key: 'upset',
    label: 'Upset Shock',
    shortLabel: 'Upset Shock',
    description: 'Bottom-seeded Drift scores major upsets over top-ranked Apex and Helios, exposing Elo order sensitivity.',
    matches: expandMatches([
      ['apex', 'helios', 4], ['helios', 'apex', 1],
      ['apex', 'vektor', 4], ['vektor', 'apex', 1],
      ['apex', 'kestrel', 4],
      ['apex', 'monolith', 5],
      ['drift', 'apex', 3], ['apex', 'drift', 1],
      ['helios', 'vektor', 3], ['vektor', 'helios', 1],
      ['helios', 'kestrel', 4], ['kestrel', 'helios', 1],
      ['helios', 'monolith', 4],
      ['drift', 'helios', 2], ['helios', 'drift', 2],
      ['vektor', 'kestrel', 3], ['kestrel', 'vektor', 2],
      ['vektor', 'monolith', 3], ['monolith', 'vektor', 1],
      ['vektor', 'drift', 4],
      ['kestrel', 'monolith', 3], ['monolith', 'kestrel', 1],
      ['kestrel', 'drift', 4],
      ['monolith', 'drift', 4], ['drift', 'monolith', 1],
    ]),
  },
  topHeavy: {
    key: 'topHeavy',
    label: 'Top-Heavy Dominance',
    shortLabel: 'Top-Heavy',
    description: 'Two S-tier leaders dominate the lower four teams while Bayesian priors keep near-undefeated ratings finite.',
    matches: expandMatches([
      ['apex', 'helios', 3], ['helios', 'apex', 2],
      ['apex', 'vektor', 6],
      ['apex', 'kestrel', 6],
      ['apex', 'monolith', 6],
      ['apex', 'drift', 6],
      ['helios', 'vektor', 5], ['vektor', 'helios', 1],
      ['helios', 'kestrel', 5],
      ['helios', 'monolith', 6],
      ['helios', 'drift', 6],
      ['vektor', 'kestrel', 2], ['kestrel', 'vektor', 2],
      ['vektor', 'monolith', 3], ['monolith', 'vektor', 2],
      ['vektor', 'drift', 3], ['drift', 'vektor', 2],
      ['kestrel', 'monolith', 2], ['monolith', 'kestrel', 2],
      ['kestrel', 'drift', 3], ['drift', 'kestrel', 2],
      ['monolith', 'drift', 2], ['drift', 'monolith', 2],
    ]),
  },
};
