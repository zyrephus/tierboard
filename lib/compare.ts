import type { CompanyOffice, CompanyState } from './types';

// Mirrors winProbability() / INDEX_SCALE = 120 in lib/company.ts.
// Kept self-contained (type-only imports) so lib/compare.ts runs cleanly under both
// `node --experimental-strip-types --test` and Next.js `tsc` (allowImportingTsExtensions=false).
const INDEX_SCALE = 120;

function winProbability(eloA: number, eloB: number): number {
  return 1 / (1 + Math.pow(10, -(eloA - eloB) / INDEX_SCALE));
}

export interface ParsedCompareSlug {
  aId: string;
  bId: string;
}

export interface OfficeLike {
  city: string;
  region?: string | null;
  country?: string | null;
  isHq?: boolean;
  is_hq?: boolean;
}

export interface CompareSummary {
  /** Bradley-Terry win probability for company A beating company B, in [0, 1]. */
  winProbA: number;
  /** Bradley-Terry win probability for company B beating company A, in [0, 1]. */
  winProbB: number;
  /** Rounded integer win percentage for A (0..100). */
  winPctA: number;
  /** Rounded integer win percentage for B (100 - winPctA). */
  winPctB: number;
  /** Company ID favored by the Bradley-Terry model, or null on an exact Elo tie. */
  favoriteId: string | null;
  /** Signed Aura gap (a.elo - b.elo), rounded to nearest integer. */
  eloGap: number;
  /** Absolute Aura gap, rounded to nearest integer. */
  absEloGap: number;
  /** Absolute rank difference when both companies have a rank; null otherwise. */
  rankGap: number | null;
  /** Absolute founded-year difference when both have foundedYear; null otherwise. */
  foundedDiff: number | null;
  /** Sector IDs shared by both companies (preserving A's order, deduplicated). */
  sharedSectors: string[];
  /** Normalized office cities shared by both companies (sorted, HQ-priority preserved). */
  sharedOfficeCities: string[];
  /** Office cities unique to company A. */
  uniqueOfficesA: string[];
  /** Office cities unique to company B. */
  uniqueOfficesB: string[];
}

export interface PopularRivalry {
  aId: string;
  bId: string;
  slug: string;
  label: string;
  a: CompanyState;
  b: CompanyState;
  winPctA: number;
  winPctB: number;
}

const SEPARATOR = '-vs-';

/**
 * Build canonical comparison URL slug: `${aId}-vs-${bId}`.
 */
export function buildCompareSlug(aId: string, bId: string): string {
  return `${aId.trim()}${SEPARATOR}${bId.trim()}`;
}

/**
 * Parse a comparison slug like `openai-vs-anthropic` or `jane-street-vs-hudson-river`
 * into `{ aId, bId }`.
 *
 * When `companyIds` is non-empty, tests every `-vs-` split position and matches both
 * sides against known IDs (case-insensitively, returning canonical IDs). This safely
 * handles hyphenated and underscored IDs (`jane-street`, `hudson-river`,
 * `safe_superintelligence`). Falls back to a standard `-vs-` split when `companyIds`
 * is empty. Rejects self-comparisons (`aId === bId`) and empty halves.
 */
export function parseCompareSlug(
  slug: string,
  companyIds: Iterable<string> = [],
): ParsedCompareSlug | null {
  if (!slug || typeof slug !== 'string') return null;

  let decoded = slug.trim();
  try {
    decoded = decodeURIComponent(decoded).trim();
  } catch {
    // Keep raw trimmed slug if malformed percent-encoding
  }
  if (!decoded) return null;

  const canonicalByLower = new Map<string, string>();
  for (const id of companyIds) {
    if (id) canonicalByLower.set(id.toLowerCase(), id);
  }

  const lower = decoded.toLowerCase();
  const splitIndices: number[] = [];
  let searchFrom = 0;
  while (searchFrom < lower.length) {
    const idx = lower.indexOf(SEPARATOR, searchFrom);
    if (idx === -1) break;
    splitIndices.push(idx);
    searchFrom = idx + 1;
  }

  if (splitIndices.length === 0) return null;

  if (canonicalByLower.size > 0) {
    for (const idx of splitIndices) {
      const leftRaw = lower.slice(0, idx).trim();
      const rightRaw = lower.slice(idx + SEPARATOR.length).trim();
      if (!leftRaw || !rightRaw) continue;
      const aId = canonicalByLower.get(leftRaw);
      const bId = canonicalByLower.get(rightRaw);
      if (aId && bId && aId !== bId) {
        return { aId, bId };
      }
    }
    return null;
  }

  // Fallback when no companyIds dictionary is provided: require an unambiguous single `-vs-`
  if (splitIndices.length !== 1) return null;
  const idx = splitIndices[0];
  const aId = decoded.slice(0, idx).trim();
  const bId = decoded.slice(idx + SEPARATOR.length).trim();
  if (!aId || !bId || aId.toLowerCase() === bId.toLowerCase()) return null;
  return { aId, bId };
}

function normalizeCityKey(city: string): string {
  return city.trim().toLowerCase().replace(/\s+/g, ' ');
}

function uniqueCityMap(offices: readonly (OfficeLike | CompanyOffice)[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const o of offices) {
    const raw = o.city?.trim();
    if (!raw) continue;
    const key = normalizeCityKey(raw);
    if (!map.has(key)) map.set(key, raw);
  }
  return map;
}

/**
 * Compute head-to-head comparison metrics between two companies and their offices.
 */
export function computeCompareSummary(
  a: Pick<CompanyState, 'id' | 'elo' | 'rank' | 'foundedYear' | 'sectors'>,
  b: Pick<CompanyState, 'id' | 'elo' | 'rank' | 'foundedYear' | 'sectors'>,
  officesA: readonly (OfficeLike | CompanyOffice)[] = [],
  officesB: readonly (OfficeLike | CompanyOffice)[] = [],
): CompareSummary {
  const winProbA = winProbability(a.elo, b.elo);
  const winProbB = 1 - winProbA;
  const winPctA = Math.round(winProbA * 100);
  const winPctB = 100 - winPctA;

  const eloGap = Math.round(a.elo - b.elo);
  const absEloGap = Math.abs(eloGap);
  const favoriteId = a.elo === b.elo ? null : a.elo > b.elo ? a.id : b.id;

  const rankGap =
    a.rank != null && b.rank != null ? Math.abs(a.rank - b.rank) : null;

  const foundedDiff =
    a.foundedYear != null && b.foundedYear != null
      ? Math.abs(a.foundedYear - b.foundedYear)
      : null;

  const bSectorSet = new Set(b.sectors);
  const sharedSectors: string[] = [];
  const seenSectors = new Set<string>();
  for (const s of a.sectors) {
    if (bSectorSet.has(s) && !seenSectors.has(s)) {
      seenSectors.add(s);
      sharedSectors.push(s);
    }
  }

  const mapA = uniqueCityMap(officesA);
  const mapB = uniqueCityMap(officesB);

  const sharedOfficeCities: string[] = [];
  const uniqueOfficesA: string[] = [];
  const uniqueOfficesB: string[] = [];

  for (const [key, label] of mapA) {
    if (mapB.has(key)) {
      sharedOfficeCities.push(label);
    } else {
      uniqueOfficesA.push(label);
    }
  }
  for (const [key, label] of mapB) {
    if (!mapA.has(key)) {
      uniqueOfficesB.push(label);
    }
  }

  return {
    winProbA,
    winProbB,
    winPctA,
    winPctB,
    favoriteId,
    eloGap,
    absEloGap,
    rankGap,
    foundedDiff,
    sharedSectors,
    sharedOfficeCities,
    uniqueOfficesA,
    uniqueOfficesB,
  };
}

/**
 * Curated tech rivalries spanning both live DB IDs (e.g. `jane_street`, `hrt`)
 * and mock E2E IDs (e.g. `jane-street`, `hudson-river`).
 */
export const CURATED_RIVALRIES: ReadonlyArray<{ aId: string; bId: string; label: string }> = [
  { aId: 'openai', bId: 'anthropic', label: 'Frontier AI' },
  { aId: 'jane_street', bId: 'citadel', label: 'Quant Titans' },
  { aId: 'jane-street', bId: 'citadel', label: 'Quant Titans' },
  { aId: 'google', bId: 'meta', label: 'Big Tech' },
  { aId: 'jane_street', bId: 'hrt', label: 'Market Makers' },
  { aId: 'jane-street', bId: 'hudson-river', label: 'Market Makers' },
  { aId: 'openai', bId: 'deepmind', label: 'Research Labs' },
  { aId: 'figma', bId: 'linear', label: 'Product Craft' },
  { aId: 'stripe', bId: 'nvidia', label: 'Infra Giants' },
  { aId: 'vercel', bId: 'figma', label: 'Design & Cloud' },
  { aId: 'apple', bId: 'google', label: 'Tech Platforms' },
  { aId: 'spacex', bId: 'anduril', label: 'Hard Tech' },
];

/**
 * Return up to `limit` (default 6) curated rivalries whose companies both exist in `companies`.
 */
export function getPopularRivalries(
  companies: Record<string, CompanyState>,
  limit = 6,
): PopularRivalry[] {
  const out: PopularRivalry[] = [];
  const seenPairs = new Set<string>();

  for (const item of CURATED_RIVALRIES) {
    if (out.length >= limit) break;
    const a = companies[item.aId];
    const b = companies[item.bId];
    if (!a || !b || a.id === b.id) continue;

    const pairKey = [a.id, b.id].sort().join('::');
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const winPctA = Math.round(winProbability(a.elo, b.elo) * 100);
    out.push({
      aId: a.id,
      bId: b.id,
      slug: buildCompareSlug(a.id, b.id),
      label: item.label,
      a,
      b,
      winPctA,
      winPctB: 100 - winPctA,
    });
  }

  return out;
}

/**
 * Human-readable team size cell value for the side-by-side spec table.
 */
export function formatTeamSize(
  company: Pick<CompanyState, 'employeeBand' | 'employeeCount'>,
): string {
  if (company.employeeBand && company.employeeCount != null) {
    return `${company.employeeBand} (~${company.employeeCount.toLocaleString('en-US')})`;
  }
  if (company.employeeBand) return company.employeeBand;
  if (company.employeeCount != null) return company.employeeCount.toLocaleString('en-US');
  return '—';
}
