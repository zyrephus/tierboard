// @ts-expect-error -- .ts extension is required for `node --experimental-strip-types --test`
import { winProbability } from './company.ts';
import type { CompanyState, VoteHistoryEntry } from './types';

export type VoteRecord = VoteHistoryEntry;
export type PersonalTier = 'S' | 'A' | 'B' | 'C' | 'D';

export const VOTE_HISTORY_KEY = 'tierboard:voteHistory';
export const MAX_VOTE_HISTORY = 500;

export interface PersonalCompanyRecord {
  companyId: string;
  wins: number;
  losses: number;
  games: number;
  netWins: number;
  winRate: number;
  tier: PersonalTier;
}

export interface SectorAffinity {
  sectorId: string;
  wins: number;
  losses: number;
  appearances: number;
  winRate: number;
}

export interface PersonalStats {
  totalVotes: number;
  uniqueCompanies: number;
  records: Record<string, PersonalCompanyRecord>;
  rankedCompanies: PersonalCompanyRecord[];
  tiers: Record<PersonalTier, PersonalCompanyRecord[]>;
  crowdAgreementPct: number | null;
  upsetCount: number;
  sectorAffinity: SectorAffinity[];
}

function isValidVoteRecord(value: unknown): value is VoteRecord {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.winner === 'string' &&
    v.winner.length > 0 &&
    typeof v.loser === 'string' &&
    v.loser.length > 0 &&
    typeof v.delta === 'number' &&
    Number.isFinite(v.delta) &&
    typeof v.ts === 'number' &&
    Number.isFinite(v.ts)
  );
}

export function loadVoteHistory(): VoteRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(VOTE_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidVoteRecord).slice(0, MAX_VOTE_HISTORY);
  } catch {
    return [];
  }
}

export function saveVoteHistory(history: VoteRecord[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const trimmed = history.slice(0, MAX_VOTE_HISTORY);
    localStorage.setItem(VOTE_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors (SSR, private browsing, quota exceeded).
  }
}

export function clearVoteHistory(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(VOTE_HISTORY_KEY);
  } catch {
    // Ignore storage errors (SSR, private browsing).
  }
}

function personalTierFor(winRate: number): PersonalTier {
  if (winRate >= 0.8) return 'S';
  if (winRate >= 0.6) return 'A';
  if (winRate >= 0.4) return 'B';
  if (winRate >= 0.2) return 'C';
  return 'D';
}

export function computePersonalStats(
  history: readonly VoteRecord[],
  companies: Record<string, CompanyState>,
): PersonalStats {
  const tally = new Map<string, { wins: number; losses: number }>();
  const sectorTally = new Map<string, { wins: number; losses: number }>();

  let ratedVotes = 0;
  let agreedVotes = 0;
  let upsetCount = 0;

  const touchCompany = (id: string) => {
    let entry = tally.get(id);
    if (!entry) {
      entry = { wins: 0, losses: 0 };
      tally.set(id, entry);
    }
    return entry;
  };

  const touchSector = (sectorId: string) => {
    let entry = sectorTally.get(sectorId);
    if (!entry) {
      entry = { wins: 0, losses: 0 };
      sectorTally.set(sectorId, entry);
    }
    return entry;
  };

  for (const vote of history) {
    touchCompany(vote.winner).wins += 1;
    touchCompany(vote.loser).losses += 1;

    const winnerCo = companies[vote.winner];
    const loserCo = companies[vote.loser];

    if (winnerCo && loserCo) {
      const p = winProbability(winnerCo.elo, loserCo.elo);
      ratedVotes += 1;
      if (p >= 0.5) agreedVotes += 1;
      if (p < 0.4) upsetCount += 1;
    }

    if (winnerCo) {
      for (const sectorId of winnerCo.sectors) {
        touchSector(sectorId).wins += 1;
      }
    }
    if (loserCo) {
      for (const sectorId of loserCo.sectors) {
        touchSector(sectorId).losses += 1;
      }
    }
  }

  const rankedCompanies: PersonalCompanyRecord[] = [];
  for (const [companyId, { wins, losses }] of tally.entries()) {
    const games = wins + losses;
    const netWins = wins - losses;
    const winRate = games > 0 ? wins / games : 0;
    rankedCompanies.push({
      companyId,
      wins,
      losses,
      games,
      netWins,
      winRate,
      tier: personalTierFor(winRate),
    });
  }

  rankedCompanies.sort(
    (a, b) =>
      b.netWins - a.netWins ||
      b.winRate - a.winRate ||
      b.wins - a.wins ||
      a.companyId.localeCompare(b.companyId),
  );

  const records: Record<string, PersonalCompanyRecord> = {};
  const tiers: Record<PersonalTier, PersonalCompanyRecord[]> = {
    S: [],
    A: [],
    B: [],
    C: [],
    D: [],
  };

  for (const rec of rankedCompanies) {
    records[rec.companyId] = rec;
    tiers[rec.tier].push(rec);
  }

  const sectorAffinity: SectorAffinity[] = [];
  for (const [sectorId, { wins, losses }] of sectorTally.entries()) {
    const appearances = wins + losses;
    if (appearances < 2) continue;
    sectorAffinity.push({
      sectorId,
      wins,
      losses,
      appearances,
      winRate: wins / appearances,
    });
  }

  sectorAffinity.sort(
    (a, b) =>
      b.winRate - a.winRate ||
      b.appearances - a.appearances ||
      a.sectorId.localeCompare(b.sectorId),
  );

  const crowdAgreementPct =
    ratedVotes > 0 ? Math.round((agreedVotes / ratedVotes) * 1000) / 10 : null;

  return {
    totalVotes: history.length,
    uniqueCompanies: rankedCompanies.length,
    records,
    rankedCompanies,
    tiers,
    crowdAgreementPct,
    upsetCount,
    sectorAffinity,
  };
}
