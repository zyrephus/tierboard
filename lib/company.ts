import type { CompanyState, MacroRegion } from './types';

// Bradley-Terry win probability from two Prestige Index values.
// recompute_rankings() publishes elo = 1500 + 120*log10(p), so
// log10(p_a/p_b) = (elo_a - elo_b)/120 and P(a beats b) = 1/(1 + 10^-(delta/120)).
// Equivalently p_i / (p_i + p_j) where p_i = 10^((elo_i - 1500) / 120).
// The 120 is the index scale — the chess 400 would flatten every matchup.
export const INDEX_SCALE = 120;

export function winProbability(eloA: number, eloB: number): number {
  return 1 / (1 + Math.pow(10, -(eloA - eloB) / INDEX_SCALE));
}

// A company is only ranked once the hourly batch has scored it; until then its
// elo is the 1500 default and would sit mid-pack on nothing.
export const isRanked = (c: CompanyState) => c.games > 0;

export interface SectorStanding {
  sectorId: string;
  rank: number;
  total: number;
}

export function sectorStandings(
  company: CompanyState,
  companies: Record<string, CompanyState>,
): SectorStanding[] {
  const ranked = Object.values(companies).filter(isRanked);
  return company.sectors.map(sectorId => {
    const peers = ranked
      .filter(c => c.sectors.includes(sectorId))
      .sort((a, b) => b.elo - a.elo || (a.id < b.id ? -1 : 1));
    return {
      sectorId,
      rank: peers.findIndex(c => c.id === company.id) + 1,
      total: peers.length,
    };
  });
}

// Nearest-elo ranked peers, preferring companies that share a sector. These are
// the matchups worth predicting — a coin-flip against a peer beats a 99% romp.
export function closestPeers(
  company: CompanyState,
  companies: Record<string, CompanyState>,
  limit = 6,
): CompanyState[] {
  const ranked = Object.values(companies).filter(c => isRanked(c) && c.id !== company.id);
  const shared = ranked.filter(c => c.sectors.some(s => company.sectors.includes(s)));
  const pool = shared.length >= limit ? shared : ranked;
  return pool
    .sort((a, b) => Math.abs(a.elo - company.elo) - Math.abs(b.elo - company.elo))
    .slice(0, limit);
}

/**
 * Mean Bradley-Terry expected win probability against a pool of ranked opponents
 * (excluding `company` itself). Returns `null` if no opponents exist in the pool.
 */
export function expectedWinRate(
  company: CompanyState,
  pool: CompanyState[],
): number | null {
  const opponents = pool.filter(c => isRanked(c) && c.id !== company.id);
  if (opponents.length === 0) return null;
  let sum = 0;
  for (const opp of opponents) {
    sum += winProbability(company.elo, opp.elo);
  }
  return sum / opponents.length;
}

export interface ExpectedWinSummary {
  vsField: number | null;
  vsPrimarySector: number | null;
  primarySectorId: string | null;
  overallRank: number | null;
  rankedTotal: number;
  /** Top X% of ranked companies (1–100, lower is better). */
  topPercent: number | null;
}

export function expectedWinRates(
  company: CompanyState,
  companies: Record<string, CompanyState>,
): ExpectedWinSummary {
  const rankedAll = Object.values(companies)
    .filter(isRanked)
    .sort((a, b) => b.elo - a.elo || (a.id < b.id ? -1 : 1));
  const rankedTotal = rankedAll.length;
  const primarySectorId = company.sectors[0] ?? null;

  if (!isRanked(company)) {
    return {
      vsField: null,
      vsPrimarySector: null,
      primarySectorId,
      overallRank: null,
      rankedTotal,
      topPercent: null,
    };
  }

  const idx = rankedAll.findIndex(c => c.id === company.id);
  const overallRank = idx >= 0 ? idx + 1 : company.rank;
  const topPercent =
    overallRank != null && rankedTotal > 0
      ? Math.max(1, Math.min(100, Math.ceil((overallRank / rankedTotal) * 100)))
      : null;

  const vsField = expectedWinRate(company, rankedAll);
  const vsPrimarySector = primarySectorId
    ? expectedWinRate(
        company,
        rankedAll.filter(c => c.sectors.includes(primarySectorId)),
      )
    : null;

  return {
    vsField,
    vsPrimarySector,
    primarySectorId,
    overallRank,
    rankedTotal,
    topPercent,
  };
}

export interface PeerMatchup {
  company: CompanyState;
  winProb: number;
  sameSector: boolean;
}

/**
 * Closest rivals for the right sticky rail: 4–5 same-sector peers nearest in Aura,
 * smoothly backfilled with nearest-Aura board peers only when a sector has fewer
 * than `limit` ranked peers.
 */
export function similarCompanies(
  company: CompanyState,
  companies: Record<string, CompanyState>,
  limit = 5,
): PeerMatchup[] {
  const ranked = Object.values(companies).filter(c => isRanked(c) && c.id !== company.id);
  const byDist = (a: CompanyState, b: CompanyState) =>
    Math.abs(a.elo - company.elo) - Math.abs(b.elo - company.elo) ||
    b.elo - a.elo ||
    (a.id < b.id ? -1 : 1);

  const sameSector = ranked
    .filter(c => c.sectors.some(s => company.sectors.includes(s)))
    .sort(byDist);
  const otherSector = ranked
    .filter(c => !c.sectors.some(s => company.sectors.includes(s)))
    .sort(byDist);

  const chosen: PeerMatchup[] = [];
  for (const c of sameSector) {
    if (chosen.length >= limit) break;
    chosen.push({ company: c, winProb: winProbability(company.elo, c.elo), sameSector: true });
  }
  for (const c of otherSector) {
    if (chosen.length >= limit) break;
    chosen.push({ company: c, winProb: winProbability(company.elo, c.elo), sameSector: false });
  }
  return chosen;
}

export interface MatchupIntelligence {
  /** Peers in ~45–55% predicted win rate (or closest contested peers if none fall strictly inside). */
  tossUps: PeerMatchup[];
  /** True when `tossUps` are strictly within [0.45, 0.55]. */
  tossUpsExact: boolean;
  /** Peers where the model favors `company` (>50%), prioritizing sector & strongest advantages. */
  favored: PeerMatchup[];
  /** Toughest opponents on the board/sector (lowest predicted win % for `company`). */
  toughest: PeerMatchup[];
}

export function matchupIntelligence(
  company: CompanyState,
  companies: Record<string, CompanyState>,
  options: { tossUpLimit?: number; listLimit?: number } = {},
): MatchupIntelligence {
  const tossUpLimit = options.tossUpLimit ?? 4;
  const listLimit = options.listLimit ?? 5;
  const ranked = Object.values(companies).filter(c => isRanked(c) && c.id !== company.id);

  const all: PeerMatchup[] = ranked.map(c => ({
    company: c,
    winProb: winProbability(company.elo, c.elo),
    sameSector: c.sectors.some(s => company.sectors.includes(s)),
  }));

  // 1. Toss-up rivals: strictly 45%–55% predicted Bradley-Terry win rate
  const exactTossUps = all
    .filter(m => m.winProb >= 0.45 && m.winProb <= 0.55)
    .sort((a, b) => {
      const distDiff = Math.abs(a.winProb - 0.5) - Math.abs(b.winProb - 0.5);
      if (Math.abs(distDiff) > 1e-6) return distDiff;
      if (a.sameSector !== b.sameSector) return a.sameSector ? -1 : 1;
      return a.company.id < b.company.id ? -1 : 1;
    })
    .slice(0, tossUpLimit);

  const tossUpsExact = exactTossUps.length > 0;
  const tossUps = tossUpsExact
    ? exactTossUps
    : [...all]
        .sort((a, b) => {
          const distDiff = Math.abs(a.winProb - 0.5) - Math.abs(b.winProb - 0.5);
          if (Math.abs(distDiff) > 1e-6) return distDiff;
          if (a.sameSector !== b.sameSector) return a.sameSector ? -1 : 1;
          return a.company.id < b.company.id ? -1 : 1;
        })
        .slice(0, Math.min(2, tossUpLimit));

  const tossUpIds = new Set(exactTossUps.map(m => m.company.id));

  // 2. Strongest Advantages ("Model favors [Company] over")
  // Prefer peers where model clearly favors `company` (> 50%), prioritizing same-sector
  // peers when available and sorting by strongest predicted win %.
  const favoredAll = all.filter(m => m.winProb > 0.5 && !tossUpIds.has(m.company.id));
  const favoredPool = favoredAll.length > 0 ? favoredAll : all.filter(m => m.winProb > 0.5);
  const favoredSameSector = favoredPool.filter(m => m.sameSector);
  const favoredOther = favoredPool.filter(m => !m.sameSector);

  const byAdvantageDesc = (a: PeerMatchup, b: PeerMatchup) =>
    b.winProb - a.winProb || (a.company.id < b.company.id ? -1 : 1);

  const favored: PeerMatchup[] = [];
  if (favoredSameSector.length >= listLimit) {
    favored.push(...[...favoredSameSector].sort(byAdvantageDesc).slice(0, listLimit));
  } else {
    // Include same-sector advantages plus strongest board peers for rich context
    const combined = [
      ...[...favoredSameSector].sort(byAdvantageDesc),
      ...[...favoredOther].sort(byAdvantageDesc),
    ];
    favored.push(...combined.slice(0, listLimit));
  }
  // Keep favored ordered cleanly by winProb descending so bars read like a waterfall
  favored.sort(byAdvantageDesc);

  // 3. Toughest Matchups: lowest winProb for `company` (strongest rivals)
  const toughest = [...all]
    .sort((a, b) => a.winProb - b.winProb || (a.company.id < b.company.id ? -1 : 1))
    .slice(0, listLimit);

  return { tossUps, tossUpsExact, favored, toughest };
}

function formatStageLead(stage: CompanyState['stage']): string | null {
  if (!stage) return null;
  switch (stage) {
    case 'Early':
    case 'Growth':
    case 'Late':
      return `${stage}-stage company`;
    case 'Public':
      return 'Public company';
    case 'Private':
      return 'Private company';
    case 'Subsidiary':
      return 'Subsidiary';
    default:
      return `${stage} company`;
  }
}

function articleForPercent(pct: number): 'a' | 'an' {
  return pct === 8 || pct === 11 || pct === 18 || (pct >= 80 && pct <= 89) ? 'an' : 'a';
}

/**
 * Generates a factual 3-bullet data brief strictly from live DB statistics.
 * Omits missing metadata fields gracefully without placeholder fluff.
 */
export function buildDataBrief(
  company: CompanyState,
  companies: Record<string, CompanyState>,
  sectorLabel: (sectorId: string) => string,
): [string, string, string] {
  const summary = expectedWinRates(company, companies);
  const standings = sectorStandings(company, companies);
  const primaryStanding = standings[0] ?? null;
  const primarySectorName = primaryStanding ? sectorLabel(primaryStanding.sectorId) : null;

  // Bullet 1: Overall & sector rank + 24h trend
  let bullet1: string;
  if (isRanked(company) && summary.overallRank != null) {
    const sectorPart =
      primaryStanding && primarySectorName
        ? ` and #${primaryStanding.rank} of ${primaryStanding.total} in ${primarySectorName}`
        : '';
    const trendPart =
      company.delta24h > 0.5
        ? `up +${company.delta24h.toFixed(1)} over the last 24h`
        : company.delta24h < -0.5
          ? `down ${company.delta24h.toFixed(1)} over the last 24h`
          : 'holding steady over the last 24h';
    bullet1 = `Ranked #${summary.overallRank} of ${summary.rankedTotal} companies overall${sectorPart} at ${Math.round(company.elo).toLocaleString()} Aura, ${trendPart}.`;
  } else {
    bullet1 = `${company.name} is currently unranked and will enter the board after the next hourly ranking run.`;
  }

  // Bullet 2: Stage, HQ city, founded year, and employee band (omitting missing fields)
  const clauses: string[] = [];
  const stageLead = formatStageLead(company.stage);
  if (stageLead) {
    clauses.push(company.hqCity ? `${stageLead} headquartered in ${company.hqCity}` : stageLead);
  } else if (company.hqCity) {
    clauses.push(`Headquartered in ${company.hqCity}`);
  }
  if (company.foundedYear != null) {
    clauses.push(`founded in ${company.foundedYear}`);
  }
  const empLabel =
    company.employeeBand ??
    (company.employeeCount != null ? `~${company.employeeCount.toLocaleString()}` : null);
  if (empLabel) {
    clauses.push(
      clauses.length > 0 ? `with ${empLabel} employees` : `Team size of ${empLabel} employees`,
    );
  }

  let bullet2: string;
  if (clauses.length > 0) {
    const first = clauses[0].charAt(0).toUpperCase() + clauses[0].slice(1);
    if (clauses.length === 1) {
      bullet2 = `${first}.`;
    } else if (clauses.length === 2) {
      const joiner = clauses[1].startsWith('with ') ? ' ' : ', ';
      bullet2 = `${first}${joiner}${clauses[1]}.`;
    } else {
      const last = clauses[clauses.length - 1];
      const mid = clauses.slice(1, -1).join(', ');
      const lastJoiner = last.startsWith('with ') ? ' ' : ', ';
      bullet2 = `${first}, ${mid}${lastJoiner}${last}.`;
    }
  } else if (company.valuation || company.workPolicy) {
    const extras = [
      company.valuation ? `Valued at ${company.valuation}` : null,
      company.workPolicy ? `${company.workPolicy} work policy` : null,
    ].filter(Boolean);
    bullet2 = `${extras.join(' · ')}.`;
  } else {
    bullet2 = primarySectorName
      ? `Tracked in the ${primarySectorName} sector across ${company.games.toLocaleString()} matchups.`
      : `Tracked on TierBoard across ${company.games.toLocaleString()} matchups.`;
  }

  // Bullet 3: Expected win rate vs. full field + top X% percentile of ranked companies
  let bullet3: string;
  if (isRanked(company) && summary.vsField != null && summary.topPercent != null) {
    const fieldPct = Math.round(summary.vsField * 100);
    const sectorPctPart =
      summary.vsPrimarySector != null && primarySectorName
        ? ` (${Math.round(summary.vsPrimarySector * 100)}% within ${primarySectorName})`
        : '';
    bullet3 = `Projects ${articleForPercent(fieldPct)} ${fieldPct}% expected win rate against the full ranked field${sectorPctPart}, placing in the top ${summary.topPercent}% of ranked companies.`;
  } else {
    const sectorText =
      company.sectors.length > 0
        ? company.sectors.map(sectorLabel).join(', ')
        : 'the TierBoard index';
    bullet3 = `Categorized under ${sectorText} — cast a matchup vote to help establish its live Bradley-Terry standing.`;
  }

  return [bullet1, bullet2, bullet3];
}

export interface OfficeRow {
  city: string;
  region: string | null;
  macro_region?: MacroRegion | null;
  country: string | null;
  is_hq: boolean;
}

export const MACRO_REGION_ORDER: readonly MacroRegion[] = [
  'North America',
  'Europe',
  'Asia-Pacific',
  'Other',
];

const COUNTRY_TO_MACRO_REGION: Record<string, MacroRegion> = {
  // North America
  US: 'North America',
  USA: 'North America',
  'UNITED STATES': 'North America',
  CA: 'North America',
  CAN: 'North America',
  CANADA: 'North America',
  MX: 'North America',
  MEX: 'North America',
  MEXICO: 'North America',
  // Europe
  UK: 'Europe',
  GB: 'Europe',
  GBR: 'Europe',
  'UNITED KINGDOM': 'Europe',
  IE: 'Europe',
  IRELAND: 'Europe',
  FR: 'Europe',
  FRANCE: 'Europe',
  DE: 'Europe',
  GERMANY: 'Europe',
  NL: 'Europe',
  NETHERLANDS: 'Europe',
  CH: 'Europe',
  SWITZERLAND: 'Europe',
  SE: 'Europe',
  SWEDEN: 'Europe',
  ES: 'Europe',
  SPAIN: 'Europe',
  IT: 'Europe',
  ITALY: 'Europe',
  PL: 'Europe',
  POLAND: 'Europe',
  NO: 'Europe',
  NORWAY: 'Europe',
  DK: 'Europe',
  DENMARK: 'Europe',
  FI: 'Europe',
  FINLAND: 'Europe',
  AT: 'Europe',
  AUSTRIA: 'Europe',
  BE: 'Europe',
  BELGIUM: 'Europe',
  PT: 'Europe',
  PORTUGAL: 'Europe',
  CZ: 'Europe',
  CZECHIA: 'Europe',
  RO: 'Europe',
  ROMANIA: 'Europe',
  EE: 'Europe',
  ESTONIA: 'Europe',
  // Asia-Pacific
  JP: 'Asia-Pacific',
  JAPAN: 'Asia-Pacific',
  SG: 'Asia-Pacific',
  SINGAPORE: 'Asia-Pacific',
  IN: 'Asia-Pacific',
  INDIA: 'Asia-Pacific',
  AU: 'Asia-Pacific',
  AUSTRALIA: 'Asia-Pacific',
  KR: 'Asia-Pacific',
  'SOUTH KOREA': 'Asia-Pacific',
  CN: 'Asia-Pacific',
  CHINA: 'Asia-Pacific',
  HK: 'Asia-Pacific',
  'HONG KONG': 'Asia-Pacific',
  TW: 'Asia-Pacific',
  TAIWAN: 'Asia-Pacific',
  NZ: 'Asia-Pacific',
  'NEW ZEALAND': 'Asia-Pacific',
  VN: 'Asia-Pacific',
  VIETNAM: 'Asia-Pacific',
  ID: 'Asia-Pacific',
  INDONESIA: 'Asia-Pacific',
  TH: 'Asia-Pacific',
  THAILAND: 'Asia-Pacific',
  MY: 'Asia-Pacific',
  MALAYSIA: 'Asia-Pacific',
  PH: 'Asia-Pacific',
  PHILIPPINES: 'Asia-Pacific',
};

export function resolveOfficeMacroRegion(office: Pick<OfficeRow, 'macro_region' | 'country'>): MacroRegion {
  if (office.macro_region && MACRO_REGION_ORDER.includes(office.macro_region)) {
    return office.macro_region;
  }
  const key = office.country?.trim().toUpperCase() ?? '';
  return COUNTRY_TO_MACRO_REGION[key] ?? 'Other';
}

export interface OfficeGroup {
  region: MacroRegion;
  offices: OfficeRow[];
}

export function groupOfficesByMacroRegion(offices: OfficeRow[]): OfficeGroup[] {
  const buckets = new Map<MacroRegion, OfficeRow[]>();
  for (const region of MACRO_REGION_ORDER) buckets.set(region, []);

  for (const office of offices) {
    const region = resolveOfficeMacroRegion(office);
    buckets.get(region)!.push(office);
  }

  const groups: OfficeGroup[] = [];
  for (const region of MACRO_REGION_ORDER) {
    const list = buckets.get(region)!;
    if (list.length === 0) continue;
    list.sort((a, b) => {
      if (a.is_hq !== b.is_hq) return a.is_hq ? -1 : 1;
      return a.city.localeCompare(b.city);
    });
    groups.push({ region, offices: list });
  }
  return groups;
}

export interface HistoryStats {
  peak: number | null;
  low: number | null;
  periodChange: number | null;
  momentum30d: number | null;
}

const DAY_MS = 86_400_000;

/**
 * Computes Peak Aura, Low Aura, active-window period change, and optional 30d momentum
 * from timestamped Aura history series points.
 */
export function computeHistoryStats(
  activePoints: { t: number; elo: number }[],
  longPoints?: { t: number; elo: number }[],
): HistoryStats {
  if (activePoints.length === 0) {
    return { peak: null, low: null, periodChange: null, momentum30d: null };
  }
  let peak = -Infinity;
  let low = Infinity;
  for (const p of activePoints) {
    if (p.elo > peak) peak = p.elo;
    if (p.elo < low) low = p.elo;
  }
  const periodChange =
    activePoints.length >= 2
      ? activePoints[activePoints.length - 1].elo - activePoints[0].elo
      : null;

  let momentum30d: number | null = null;
  const refSeries = longPoints && longPoints.length >= 2 ? longPoints : activePoints;
  if (refSeries.length >= 2) {
    const latest = refSeries[refSeries.length - 1];
    const oldest = refSeries[0];
    // Only compute 30d momentum when the series spans at least 20 days.
    if (latest.t - oldest.t >= 20 * DAY_MS) {
      const targetTs = latest.t - 30 * DAY_MS;
      let closest = refSeries[0];
      let bestDist = Math.abs(closest.t - targetTs);
      for (const pt of refSeries) {
        const d = Math.abs(pt.t - targetTs);
        if (d < bestDist) {
          bestDist = d;
          closest = pt;
        }
      }
      momentum30d = latest.elo - closest.elo;
    }
  }

  return { peak, low, periodChange, momentum30d };
}
