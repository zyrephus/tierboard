import type { VoteDeck } from './gauntlet';

export interface Sector {
  id: string;
  label: string;
  tint: string;
  fg: string;
}

export interface Cohort {
  id: string;
  label: string;
}

export type CohortId = 'all' | 'swe' | 'pm' | 'quant' | 'design' | 'newgrad' | 'senior';

export type CompanyStage = 'Public' | 'Late' | 'Growth' | 'Early' | 'Private' | 'Subsidiary';
export type EmployeeBand = '<50' | '50–250' | '250–1k' | '1k–10k' | '10k+';
export type WorkPolicy = 'In-Office' | 'Hybrid' | 'Remote';
export type MacroRegion = 'North America' | 'Europe' | 'Asia-Pacific' | 'Other';

export interface CompanyOffice {
  city: string;
  region: string | null;
  macroRegion?: MacroRegion | null;
  country: string | null;
  lat?: number;
  lng?: number;
  isHq: boolean;
}

export interface CompanyBase {
  id: string;
  name: string;
  tagline: string;
  sectors: string[];
  elo: number;
  startingElo: number;
  votes: number;
  wins: number;
  losses: number;
  logoUrl: string | null;
  websiteUrl: string | null;
  games: number;
  indexSe?: number;
  stage?: CompanyStage | null;
  hqCity?: string | null;
  foundedYear?: number | null;
  employeeCount?: number | null;
  employeeBand?: EmployeeBand | null;
  valuation?: string | null;
  workPolicy?: WorkPolicy | null;
  coreFocus?: string[] | null;
  description?: string | null;
  fundingSummary?: string | null;
}

export interface CompanyState extends CompanyBase {
  delta24h: number;
  rankPrev: number | null;
  rank: number | null;
}

export interface VoteHistoryEntry {
  winner: string;
  loser: string;
  delta: number;
  ts: number;
}

export interface StoreState {
  companies: Record<string, CompanyState>;
  sectors: Sector[];
  totalVotes: number;
  userVotes: number;
  history: VoteHistoryEntry[];
  loaded: boolean;
  // First matchup + pre-queued stacked cards, picked at load time so all 6
  // logos and palettes can be preloaded before first paint.
  initialPair: [string, string] | null;
  initialDeck: VoteDeck | null;
}
