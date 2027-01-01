import type { CompanyState, Sector } from './types';
import type { Tier } from './tier';

// Mirrors INDEX_SCALE = 120 in lib/company.ts (Bradley-Terry index scale)
// so this module stays pure and runnable under both Next.js and Node strip-types.
const DEFAULT_INDEX_SCALE = 120;

function defaultWinProbability(eloA: number, eloB: number): number {
  return 1 / (1 + Math.pow(10, -(eloA - eloB) / DEFAULT_INDEX_SCALE));
}

function tierForRank(rank: number): Tier {
  if (rank <= 20) return 'S';
  if (rank <= 50) return 'A';
  if (rank <= 100) return 'B';
  if (rank <= 200) return 'C';
  return 'D';
}

export interface PulseCompany extends CompanyState {
  rank: number;
  tier: Tier;
}

export interface NeckAndNeckBattle {
  higher: PulseCompany;
  lower: PulseCompany;
  gap: number;
  winProbHigher: number;
  winProbLower: number;
  compareHref: string;
}

export interface DividedCompany {
  company: PulseCompany;
  winRate: number;
  splitDistance: number;
  totalDecisions: number;
}

export interface SectorHeatItem {
  sectorId: string;
  label: string;
  tint: string;
  fg: string;
  avgDelta24h: number;
  companyCount: number;
  leaderName: string;
}

export interface SectorHeatSummary {
  surging: SectorHeatItem[];
  cooling: SectorHeatItem[];
}

export type CalibrationStatus = 'new' | 'calibrating' | 'active';

export interface CalibratingEntrant {
  company: CompanyState;
  rank: number | null;
  tier: Tier | null;
  status: CalibrationStatus;
}

export interface PulseDigest {
  indexedCount: number;
  rankedCount: number;
  totalVotes: number;
  topRisers: PulseCompany[];
  topFallers: PulseCompany[];
  neckAndNeckBattles: NeckAndNeckBattle[];
  mostDivided: DividedCompany[];
  sectorHeat: SectorHeatSummary;
  calibratingOrNew: CalibratingEntrant[];
  headline: string;
}

export interface BuildPulseOptions {
  totalVotes?: number;
  moversLimit?: number;
  maxGap?: number;
  battlesLimit?: number;
  minDividedGames?: number;
  dividedLimit?: number;
  sectorHeatLimit?: number;
  calibratingLimit?: number;
  winProbabilityFn?: (eloA: number, eloB: number) => number;
}

function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function formatSignedDelta(delta: number): string {
  const rounded = round1(delta);
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}`;
}

function formatAura(elo: number): string {
  return Math.round(elo).toLocaleString('en-US');
}

/**
 * Deterministic 2-sentence Bloomberg/editorial wire headline summarizing the
 * top 24h mover, the tightest adjacent rivalry spread, and consensus odds.
 */
export function buildDigestHeadline(
  digest: Pick<
    PulseDigest,
    'indexedCount' | 'rankedCount' | 'topRisers' | 'topFallers' | 'neckAndNeckBattles' | 'mostDivided'
  >,
): string {
  const topRiser = digest.topRisers[0];
  const topFaller = digest.topFallers[0];

  let sentence1: string;
  if (topRiser && topFaller) {
    sentence1 = `${topRiser.name} leads 24h momentum (${formatSignedDelta(topRiser.delta24h)} Aura to ${formatAura(topRiser.elo)}) while ${topFaller.name} slides ${formatSignedDelta(topFaller.delta24h)} across ${digest.indexedCount} indexed companies.`;
  } else if (topRiser) {
    sentence1 = `${topRiser.name} paces 24h momentum (${formatSignedDelta(topRiser.delta24h)} Aura to ${formatAura(topRiser.elo)}) across ${digest.indexedCount} indexed companies.`;
  } else if (topFaller) {
    sentence1 = `${topFaller.name} posts the sharpest 24h pullback (${formatSignedDelta(topFaller.delta24h)} Aura to ${formatAura(topFaller.elo)}) across ${digest.indexedCount} indexed companies.`;
  } else {
    sentence1 = `Prestige index holds steady across ${digest.indexedCount} indexed companies with no 24h swings above 0.5 Aura.`;
  }

  const tightest = digest.neckAndNeckBattles[0];
  const mostSplit = digest.mostDivided[0];

  let sentence2: string;
  if (tightest) {
    const hiPct = Math.round(tightest.winProbHigher * 100);
    const loPct = 100 - hiPct;
    sentence2 = `The tightest race separates #${tightest.higher.rank} ${tightest.higher.name} and #${tightest.lower.rank} ${tightest.lower.name} by ${round1(tightest.gap).toFixed(1)} Aura, with consensus odds at ${hiPct}%–${loPct}%.`;
  } else if (mostSplit) {
    const pct = (mostSplit.winRate * 100).toFixed(1);
    sentence2 = `Community conviction is most divided on #${mostSplit.company.rank} ${mostSplit.company.name} at a ${pct}% win rate across ${mostSplit.totalDecisions.toLocaleString('en-US')} decisions.`;
  } else {
    sentence2 = `All ${digest.rankedCount} ranked companies remain separated by clear rating tiers with live votes calibrating the next hourly batch.`;
  }

  return `${sentence1} ${sentence2}`;
}

/**
 * Pure, deterministic market-movers intelligence engine.
 * Reads only company columns already present on main.
 */
export function buildPulseDigest(
  companiesInput: Record<string, CompanyState> | CompanyState[],
  sectors: Sector[] = [],
  options: BuildPulseOptions = {},
): PulseDigest {
  const {
    moversLimit = 6,
    maxGap = 15,
    battlesLimit = 6,
    minDividedGames = 20,
    dividedLimit = 6,
    sectorHeatLimit = 3,
    calibratingLimit = 5,
    winProbabilityFn = defaultWinProbability,
  } = options;

  const allCompanies = Array.isArray(companiesInput)
    ? companiesInput
    : Object.values(companiesInput);

  const rankedRaw = allCompanies
    .filter(c => c.games > 0)
    .sort((a, b) => b.elo - a.elo || compareId(a.id, b.id));

  const ranked: PulseCompany[] = rankedRaw.map((c, idx) => {
    const rank = idx + 1;
    return {
      ...c,
      rank,
      tier: tierForRank(rank),
    };
  });

  const rankedById = new Map(ranked.map(c => [c.id, c]));

  const computedVotes = Math.round(
    allCompanies.reduce((sum, c) => sum + Math.max(0, c.votes), 0) / 2,
  );
  const totalVotes = options.totalVotes ?? computedVotes;

  // 1. Top Risers & Top Fallers (|delta24h| > 0.5, stable tie-breaking)
  const topRisers = ranked
    .filter(c => c.delta24h > 0.5)
    .sort((a, b) => b.delta24h - a.delta24h || b.elo - a.elo || compareId(a.id, b.id))
    .slice(0, moversLimit);

  const topFallers = ranked
    .filter(c => c.delta24h < -0.5)
    .sort((a, b) => a.delta24h - b.delta24h || b.elo - a.elo || compareId(a.id, b.id))
    .slice(0, moversLimit);

  // 2. Neck-and-Neck Battles: adjacent ranked pairs within <= maxGap Aura
  const battles: NeckAndNeckBattle[] = [];
  for (let i = 0; i < ranked.length - 1; i++) {
    const higher = ranked[i];
    const lower = ranked[i + 1];
    const gap = round1(Math.max(0, higher.elo - lower.elo));
    if (gap <= maxGap) {
      const winProbHigher = winProbabilityFn(higher.elo, lower.elo);
      battles.push({
        higher,
        lower,
        gap,
        winProbHigher,
        winProbLower: 1 - winProbHigher,
        compareHref: `/compare/${higher.id}-vs-${lower.id}`,
      });
    }
  }
  const neckAndNeckBattles = battles
    .sort(
      (a, b) =>
        a.gap - b.gap ||
        a.higher.rank - b.higher.rank ||
        compareId(a.higher.id, b.higher.id),
    )
    .slice(0, battlesLimit);

  // 3. Most Divided: ranked companies closest to 50/50 win rate
  const withDecisions = ranked.filter(c => c.wins + c.losses > 0);
  const maturePool = withDecisions.filter(c => c.games >= minDividedGames);
  const dividedPool = maturePool.length > 0 ? maturePool : withDecisions;

  const mostDivided: DividedCompany[] = dividedPool
    .map(company => {
      const totalDecisions = company.wins + company.losses;
      const winRate = company.wins / totalDecisions;
      return {
        company,
        winRate,
        splitDistance: Math.abs(winRate - 0.5),
        totalDecisions,
      };
    })
    .sort(
      (a, b) =>
        a.splitDistance - b.splitDistance ||
        b.company.games - a.company.games ||
        b.company.elo - a.company.elo ||
        compareId(a.company.id, b.company.id),
    )
    .slice(0, dividedLimit);

  // 4. Sector Heat: top surging vs top cooling sectors
  const sectorMeta = new Map(sectors.map(s => [s.id, s]));
  const sectorBuckets = new Map<string, PulseCompany[]>();
  for (const company of ranked) {
    for (const sectorId of company.sectors) {
      const list = sectorBuckets.get(sectorId);
      if (list) list.push(company);
      else sectorBuckets.set(sectorId, [company]);
    }
  }

  const sectorStats: SectorHeatItem[] = [];
  for (const [sectorId, members] of sectorBuckets.entries()) {
    const meta = sectorMeta.get(sectorId);
    const avgDelta24h =
      members.reduce((sum, c) => sum + c.delta24h, 0) / members.length;
    // members are already in rank/elo order because we iterated `ranked`
    sectorStats.push({
      sectorId,
      label: meta?.label ?? sectorId,
      tint: meta?.tint ?? 'oklch(0.95 0.02 290)',
      fg: meta?.fg ?? 'oklch(0.4 0.05 290)',
      avgDelta24h: round1(avgDelta24h),
      companyCount: members.length,
      leaderName: members[0].name,
    });
  }

  const surging = sectorStats
    .filter(s => s.avgDelta24h > 0.5)
    .sort(
      (a, b) =>
        b.avgDelta24h - a.avgDelta24h ||
        b.companyCount - a.companyCount ||
        compareId(a.sectorId, b.sectorId),
    )
    .slice(0, sectorHeatLimit);

  const cooling = sectorStats
    .filter(s => s.avgDelta24h < -0.5)
    .sort(
      (a, b) =>
        a.avgDelta24h - b.avgDelta24h ||
        b.companyCount - a.companyCount ||
        compareId(a.sectorId, b.sectorId),
    )
    .slice(0, sectorHeatLimit);

  // 5. Calibrating / Newest Entrants: lowest-games companies in the index
  const calibratingOrNew: CalibratingEntrant[] = [...allCompanies]
    .sort(
      (a, b) =>
        a.games - b.games ||
        (b.indexSe ?? 0) - (a.indexSe ?? 0) ||
        compareId(a.id, b.id),
    )
    .slice(0, calibratingLimit)
    .map(company => {
      const rankedEntry = rankedById.get(company.id);
      const status: CalibrationStatus =
        company.games <= 0
          ? 'new'
          : company.games < 30 || (company.indexSe != null && company.indexSe >= 8.5)
            ? 'calibrating'
            : 'active';
      return {
        company,
        rank: rankedEntry?.rank ?? null,
        tier: rankedEntry?.tier ?? null,
        status,
      };
    });

  const partial = {
    indexedCount: allCompanies.length,
    rankedCount: ranked.length,
    totalVotes,
    topRisers,
    topFallers,
    neckAndNeckBattles,
    mostDivided,
    sectorHeat: { surging, cooling },
    calibratingOrNew,
  };

  return {
    ...partial,
    headline: buildDigestHeadline(partial),
  };
}

/**
 * Crisp copyable plain-text market digest for Slack/Discord/X
 * ending with `tierboard.xyz/pulse`.
 */
export function formatPulseBrief(digest: PulseDigest): string {
  const lines: string[] = [
    `TIERBOARD PRESTIGE PULSE — ${digest.indexedCount} indexed · ${digest.totalVotes.toLocaleString('en-US')} votes`,
    digest.headline,
  ];

  if (digest.topRisers.length > 0) {
    const risers = digest.topRisers
      .slice(0, 3)
      .map(c => `${c.name} (${formatSignedDelta(c.delta24h)})`)
      .join(', ');
    lines.push(`▲ Risers: ${risers}`);
  }

  if (digest.topFallers.length > 0) {
    const fallers = digest.topFallers
      .slice(0, 3)
      .map(c => `${c.name} (${formatSignedDelta(c.delta24h)})`)
      .join(', ');
    lines.push(`▼ Fallers: ${fallers}`);
  }

  const tightest = digest.neckAndNeckBattles[0];
  if (tightest) {
    const hiPct = Math.round(tightest.winProbHigher * 100);
    const loPct = 100 - hiPct;
    lines.push(
      `⚔ Closest Rivalry: #${tightest.higher.rank} ${tightest.higher.name} vs #${tightest.lower.rank} ${tightest.lower.name} (${round1(tightest.gap).toFixed(1)} Aura · ${hiPct}%–${loPct}%)`,
    );
  }

  const divided = digest.mostDivided[0];
  if (divided) {
    lines.push(
      `⚖ Most Divided: ${divided.company.name} (${(divided.winRate * 100).toFixed(1)}% win rate · ${divided.company.wins}–${divided.company.losses})`,
    );
  }

  lines.push('tierboard.xyz/pulse');
  return lines.join('\n');
}
