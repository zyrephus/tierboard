import type { CompanyStage, CompanyState, Sector, WorkPolicy } from './types';

// Mirrors INDEX_SCALE / winProbability / isRanked from lib/company.ts so this
// module stays pure and runnable under `node --experimental-strip-types --test`
// without requiring `allowImportingTsExtensions` in tsconfig.json.
const DEFAULT_INDEX_SCALE = 120;
const defaultIsRanked = (c: CompanyState): boolean => c.games > 0;
const defaultWinProbability = (eloA: number, eloB: number): number =>
  1 / (1 + Math.pow(10, -(eloA - eloB) / DEFAULT_INDEX_SCALE));

export interface SectorReportOptions {
  isRanked?: (company: CompanyState) => boolean;
  winProbability?: (eloA: number, eloB: number) => number;
}

export const STAGE_KEYS: readonly CompanyStage[] = [
  'Public',
  'Late',
  'Growth',
  'Early',
  'Private',
  'Subsidiary',
];

export const POLICY_KEYS: readonly WorkPolicy[] = [
  'In-Office',
  'Hybrid',
  'Remote',
];

export const MOMENTUM_CUTOFF = 0.5;
export const LOW_SAMPLE_THRESHOLD = 3;

export type StageBreakdown = Record<CompanyStage, number>;
export type PolicyBreakdown = Record<WorkPolicy, number>;

export type SectorSortKey =
  | 'avgElo'
  | 'medianElo'
  | 'topLeader'
  | 'avgDelta24h'
  | 'rankedCount';

export type SortDir = 'asc' | 'desc';

export interface SectorStats {
  sector: Sector;
  rankedCount: number;
  totalCount: number;
  avgElo: number | null;
  medianElo: number | null;
  p25: number | null;
  p75: number | null;
  minElo: number | null;
  maxElo: number | null;
  spread: number | null;
  top3: CompanyState[];
  rankedCompanies: CompanyState[];
  avgDelta24h: number | null;
  risingCount: number;
  fallingCount: number;
  flatCount: number;
  stageBreakdown: StageBreakdown;
  policyBreakdown: PolicyBreakdown;
  vsFieldWinProb: number | null;
  lowSample: boolean;
}

export interface SectorReport {
  rows: SectorStats[];
  globalMinElo: number;
  globalMaxElo: number;
  globalMedianElo: number | null;
  totalRankedCompanies: number;
  indexedSectorCount: number;
  totalSectorCount: number;
}

export interface SectorHighlights {
  highestAvg: SectorStats | null;
  fastestMomentum: SectorStats | null;
  widestSpread: SectorStats | null;
}

/**
 * Deterministic linear-interpolation quantile (R-7 / NumPy default)
 * over an already-ascending array of finite numbers.
 */
export function quantile(sortedAsc: readonly number[], q: number): number | null {
  const n = sortedAsc.length;
  if (n === 0) return null;
  if (n === 1) return sortedAsc[0];
  const clamped = Math.max(0, Math.min(1, q));
  const pos = clamped * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * frac;
}

function emptyStageBreakdown(): StageBreakdown {
  return {
    Public: 0,
    Late: 0,
    Growth: 0,
    Early: 0,
    Private: 0,
    Subsidiary: 0,
  };
}

function emptyPolicyBreakdown(): PolicyBreakdown {
  return {
    'In-Office': 0,
    Hybrid: 0,
    Remote: 0,
  };
}

function byEloDesc(a: CompanyState, b: CompanyState): number {
  if (b.elo !== a.elo) return b.elo - a.elo;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Pure analytics engine computing macro Aura, momentum, composition, and
 * field win-probability statistics across every sector.
 * Unranked companies (`games === 0`) are excluded from Aura and momentum stats.
 */
export function computeSectorReport(
  companies: Record<string, CompanyState> | readonly CompanyState[],
  sectors: readonly Sector[],
  options: SectorReportOptions = {},
): SectorReport {
  const rankedFn = options.isRanked ?? defaultIsRanked;
  const winProbFn = options.winProbability ?? defaultWinProbability;

  const allList: readonly CompanyState[] = Array.isArray(companies)
    ? companies
    : Object.values(companies);
  const allRanked = allList.filter(rankedFn);
  const globalElosAsc = allRanked.map(c => c.elo).sort((a, b) => a - b);

  const globalMedianElo = quantile(globalElosAsc, 0.5);
  const globalMinElo = globalElosAsc.length > 0 ? globalElosAsc[0] : 1400;
  const globalMaxElo =
    globalElosAsc.length > 0 ? globalElosAsc[globalElosAsc.length - 1] : 1800;

  const rows: SectorStats[] = sectors.map(sector => {
    const members = allList.filter(c => c.sectors.includes(sector.id));
    const rankedMembers = members.filter(rankedFn).sort(byEloDesc);
    const rankedCount = rankedMembers.length;
    const totalCount = members.length;

    const stageBreakdown = emptyStageBreakdown();
    const policyBreakdown = emptyPolicyBreakdown();

    let eloSum = 0;
    let deltaSum = 0;
    let risingCount = 0;
    let fallingCount = 0;
    let flatCount = 0;

    for (const c of rankedMembers) {
      eloSum += c.elo;
      const d = Number.isFinite(c.delta24h) ? c.delta24h : 0;
      deltaSum += d;
      if (d > MOMENTUM_CUTOFF) risingCount += 1;
      else if (d < -MOMENTUM_CUTOFF) fallingCount += 1;
      else flatCount += 1;

      if (c.stage && c.stage in stageBreakdown) {
        stageBreakdown[c.stage] += 1;
      }
      if (c.workPolicy && c.workPolicy in policyBreakdown) {
        policyBreakdown[c.workPolicy] += 1;
      }
    }

    const elosAsc = rankedMembers.map(c => c.elo).sort((a, b) => a - b);
    const avgElo = rankedCount > 0 ? eloSum / rankedCount : null;
    const medianElo = quantile(elosAsc, 0.5);
    const p25 = quantile(elosAsc, 0.25);
    const p75 = quantile(elosAsc, 0.75);
    const minElo = rankedCount > 0 ? elosAsc[0] : null;
    const maxElo = rankedCount > 0 ? elosAsc[elosAsc.length - 1] : null;
    const spread = minElo != null && maxElo != null ? maxElo - minElo : null;
    const avgDelta24h = rankedCount > 0 ? deltaSum / rankedCount : null;
    const vsFieldWinProb =
      medianElo != null && globalMedianElo != null
        ? winProbFn(medianElo, globalMedianElo)
        : null;

    return {
      sector,
      rankedCount,
      totalCount,
      avgElo,
      medianElo,
      p25,
      p75,
      minElo,
      maxElo,
      spread,
      top3: rankedMembers.slice(0, 3),
      rankedCompanies: rankedMembers,
      avgDelta24h,
      risingCount,
      fallingCount,
      flatCount,
      stageBreakdown,
      policyBreakdown,
      vsFieldWinProb,
      lowSample: rankedCount < LOW_SAMPLE_THRESHOLD,
    };
  });

  const indexedSectorCount = rows.filter(r => r.rankedCount > 0).length;

  return {
    rows,
    globalMinElo,
    globalMaxElo,
    globalMedianElo,
    totalRankedCompanies: allRanked.length,
    indexedSectorCount,
    totalSectorCount: sectors.length,
  };
}

function sortMetric(row: SectorStats, sortBy: SectorSortKey): number | null {
  switch (sortBy) {
    case 'avgElo':
      return row.avgElo;
    case 'medianElo':
      return row.medianElo;
    case 'topLeader':
      return row.top3[0]?.elo ?? null;
    case 'avgDelta24h':
      return row.avgDelta24h;
    case 'rankedCount':
      return row.rankedCount;
  }
}

/**
 * Pure comparator for sorting SectorStats rows.
 * Null metrics (empty sectors) always sink to the bottom regardless of direction.
 */
export function compareSectorStats(
  a: SectorStats,
  b: SectorStats,
  sortBy: SectorSortKey,
  dir: SortDir = 'desc',
): number {
  const av = sortMetric(a, sortBy);
  const bv = sortMetric(b, sortBy);

  if (av === null && bv === null) {
    return a.sector.id < b.sector.id ? -1 : a.sector.id > b.sector.id ? 1 : 0;
  }
  if (av === null) return 1;
  if (bv === null) return -1;

  if (av !== bv) {
    return dir === 'desc' ? bv - av : av - bv;
  }

  // Tie-break by avgElo desc, then sector.id asc for determinism
  const aAvg = a.avgElo ?? -Infinity;
  const bAvg = b.avgElo ?? -Infinity;
  if (aAvg !== bAvg) return bAvg - aAvg;
  return a.sector.id < b.sector.id ? -1 : a.sector.id > b.sector.id ? 1 : 0;
}

export function sortSectorStats(
  rows: readonly SectorStats[],
  sortBy: SectorSortKey,
  dir: SortDir = 'desc',
): SectorStats[] {
  return [...rows].sort((a, b) => compareSectorStats(a, b, sortBy, dir));
}

/**
 * Derive headline KPI cards from the currently visible sector rows.
 */
export function pickSectorHighlights(rows: readonly SectorStats[]): SectorHighlights {
  const populated = rows.filter(r => r.rankedCount > 0);
  if (populated.length === 0) {
    return { highestAvg: null, fastestMomentum: null, widestSpread: null };
  }

  const highestAvg = sortSectorStats(populated, 'avgElo', 'desc')[0] ?? null;
  const fastestMomentum = sortSectorStats(populated, 'avgDelta24h', 'desc')[0] ?? null;

  const withSpread = populated.filter(r => r.spread !== null);
  const widestSpread =
    [...withSpread].sort((a, b) => {
      const diff = (b.spread ?? -1) - (a.spread ?? -1);
      if (diff !== 0) return diff;
      return compareSectorStats(a, b, 'avgElo', 'desc');
    })[0] ?? null;

  return { highestAvg, fastestMomentum, widestSpread };
}
