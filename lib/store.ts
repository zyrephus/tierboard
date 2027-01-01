'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase, getSessionId } from './supabase';
import type {
  CompanyState,
  StoreState,
  CohortId,
  CompanyStage,
  EmployeeBand,
  WorkPolicy,
} from './types';
import { createVoteDeck, createSeededVoteDeck, getDeckVisibleIds } from './gauntlet';
import type { DeckPickers, VoteDeck, VoteSource } from './gauntlet';
import { preloadLogoPalette } from './useLogoPalette';

const USER_VOTES_KEY = 'tierboard:userVotes';

function emptyState(): StoreState {
  return {
    companies: {},
    sectors: [],
    totalVotes: 0,
    userVotes: 0,
    history: [],
    loaded: false,
    initialPair: null,
    initialDeck: null,
  };
}

function recomputeRanks(companies: Record<string, CompanyState>, prevRanks: Record<string, number | null>) {
  const sorted = Object.values(companies).sort((a, b) => b.elo - a.elo);
  sorted.forEach((c, i) => {
    companies[c.id] = { ...c, rank: i + 1, rankPrev: prevRanks[c.id] ?? i + 1 };
  });
}

interface CompanyRow {
  id: string;
  name: string;
  tagline: string;
  elo: number;
  starting_elo: number;
  votes: number;
  wins: number;
  losses: number;
  delta_24h: number;
  logo_url: string | null;
  website_url: string | null;
  games: number;
  index_se: number | null;
  stage?: CompanyStage | null;
  hq_city?: string | null;
  founded_year?: number | null;
  employee_count?: number | null;
  employee_band?: EmployeeBand | null;
  valuation?: string | null;
  work_policy?: WorkPolicy | null;
  core_focus?: string[] | null;
  description?: string | null;
  funding_summary?: string | null;
  company_sectors: { sector_id: string }[];
}

// Preload logo images so rows reveal with their logos already painted (no pop-in).
// Capped by a timeout so a slow/broken image never blocks the initial render.
export function preloadImages(urls: string[], timeoutMs = 2000): Promise<void> {
  if (urls.length === 0 || typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve();
  }
  return new Promise(resolve => {
    let remaining = urls.length;
    const done = () => { if (--remaining <= 0) resolve(); };
    setTimeout(resolve, timeoutMs);
    for (const url of urls) {
      const img = new Image();
      img.onload = done;
      img.onerror = done;
      img.src = url;
    }
  });
}

/**
 * Eagerly warm both logo images and extracted brand palettes for all cards
 * currently in a vote deck (active pair + queued preview cards) so promoting
 * a stacked card to the front is instantaneous with zero network or color flash.
 */
export function preloadDeckVisuals(
  companies: Record<string, CompanyState>,
  deck: VoteDeck | null,
): Promise<void> {
  if (!deck) return Promise.resolve();
  const ids = [...getDeckVisibleIds(deck)];
  const urls: string[] = [];
  const palettePromises: Promise<unknown>[] = [];

  for (const id of ids) {
    const c = companies[id];
    if (!c) continue;
    if (c.logoUrl) urls.push(c.logoUrl);
    palettePromises.push(preloadLogoPalette(c.id, c.logoUrl));
  }

  return Promise.all([preloadImages(urls, 1500), ...palettePromises]).then(() => undefined);
}

function rowToState(r: CompanyRow): CompanyState {
  return {
    id: r.id,
    name: r.name,
    tagline: r.tagline,
    sectors: (r.company_sectors ?? []).map(s => s.sector_id),
    elo: Number(r.elo),
    startingElo: Number(r.starting_elo),
    votes: r.votes,
    wins: r.wins,
    losses: r.losses,
    delta24h: Number(r.delta_24h),
    logoUrl: r.logo_url,
    websiteUrl: r.website_url,
    games: r.games ?? 0,
    indexSe: r.index_se != null ? Number(r.index_se) : undefined,
    stage: r.stage ?? null,
    hqCity: r.hq_city ?? null,
    foundedYear: r.founded_year ?? null,
    employeeCount: r.employee_count ?? null,
    employeeBand: r.employee_band ?? null,
    valuation: r.valuation ?? null,
    workPolicy: r.work_policy ?? null,
    coreFocus: r.core_focus ?? null,
    description: r.description ?? null,
    fundingSummary: r.funding_summary ?? null,
    rank: null,
    rankPrev: null,
  };
}

export function effectiveElo(c: CompanyState, _cohort: CohortId): number {
  // Per-cohort ELO will come from cohort_elos table once votes accumulate.
  // Barebones v0: global ELO only.
  return c.elo;
}

type Excludable = Iterable<string | null | undefined> | string | null | undefined;

function toExcludeSet(exclude: Excludable): Set<string> {
  if (exclude == null) return new Set();
  if (typeof exclude === 'string') return new Set([exclude]);
  const out = new Set<string>();
  for (const id of exclude) if (id) out.add(id);
  return out;
}

// Filter ids by an exclusion set, but relax if exclusion would starve the pool
// below `min` candidates (so a long recently-seen list can never strand us).
function candidatePool(state: StoreState, exclude: Set<string>, min: number): string[] {
  const all = Object.keys(state.companies);
  const filtered = all.filter(id => !exclude.has(id));
  return filtered.length >= min ? filtered : all;
}

const MAX_VOTE_PENALTY = 60;
const VOTE_PENALTY_SCALE = 8;

/**
 * Logarithmic, capped vote-count penalty for matchmaking.
 * Keeps newly added / low-vote companies boosted without starving
 * established high-vote companies from entering fresh matchups.
 */
export function votePenalty(votes: number): number {
  return Math.min(MAX_VOTE_PENALTY, Math.log2(Math.max(0, votes) + 1) * VOTE_PENALTY_SCALE);
}

/**
 * Pick a fresh random pair, excluding any recently-seen / specified ids.
 * Uses close-elo + softened under-sampled weighting heuristic.
 */
export function pickFreshPair(state: StoreState, _cohort: CohortId, exclude?: Excludable): [string, string] | null {
  const ids = candidatePool(state, toExcludeSet(exclude), 2);
  if (ids.length < 2) return null;
  let best: [string, string] | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < 12; i++) {
    const a = ids[Math.floor(Math.random() * ids.length)];
    const b = ids[Math.floor(Math.random() * ids.length)];
    if (a === b) continue;
    const ca = state.companies[a], cb = state.companies[b];
    const diff = Math.abs(ca.elo - cb.elo);
    const undervote = -(votePenalty(ca.votes) + votePenalty(cb.votes));
    const score = -diff + undervote + Math.random() * 200;
    if (score > bestScore) { bestScore = score; best = [a, b]; }
  }
  return best;
}

/**
 * Pick a challenger for an existing champion.
 * Never returns the champion; avoids recently-seen / excluded ids when possible.
 */
export function pickChallenger(championId: string, state: StoreState, _cohort: CohortId, exclude?: Excludable): string | null {
  const champion = state.companies[championId];
  if (!champion) return null;
  const ex = toExcludeSet(exclude);
  ex.add(championId);
  // Always keep the champion out; relax only the recently-seen part if needed.
  let ids = candidatePool(state, ex, 2).filter(id => id !== championId);
  if (ids.length === 0) ids = Object.keys(state.companies).filter(id => id !== championId);
  if (ids.length === 0) return null;
  let best: string | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < 12; i++) {
    const id = ids[Math.floor(Math.random() * ids.length)];
    const c = state.companies[id];
    const diff = Math.abs(champion.elo - c.elo);
    const undervote = -votePenalty(c.votes);
    const score = -diff + undervote + Math.random() * 200;
    if (score > bestScore) { bestScore = score; best = id; }
  }
  return best;
}

// Kept for backward compatibility — delegates to pickFreshPair.
export function pickNextPair(state: StoreState, cohort: CohortId): [string, string] | null {
  return pickFreshPair(state, cohort);
}

/**
 * Pick a fresh pair that strictly respects `hardExclude` (never returning a
 * hard-excluded id) while softly avoiding `softExclude` (recently seen ids)
 * whenever at least 2 unseen candidates remain.
 */
export function pickDeckPair(
  state: StoreState,
  _cohort: CohortId,
  hardExclude: ReadonlySet<string>,
  softExclude?: Excludable,
): [string, string] | null {
  const all = Object.keys(state.companies);
  const strictPool = all.filter(id => !hardExclude.has(id));
  if (strictPool.length < 2) return null;

  const soft = toExcludeSet(softExclude);
  const preferredPool = strictPool.filter(id => !soft.has(id));
  const ids = preferredPool.length >= 2 ? preferredPool : strictPool;

  let best: [string, string] | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < 12; i++) {
    const a = ids[Math.floor(Math.random() * ids.length)];
    const b = ids[Math.floor(Math.random() * ids.length)];
    if (a === b) continue;
    const ca = state.companies[a], cb = state.companies[b];
    const diff = Math.abs(ca.elo - cb.elo);
    const undervote = -(votePenalty(ca.votes) + votePenalty(cb.votes));
    const score = -diff + undervote + Math.random() * 200;
    if (score > bestScore) { bestScore = score; best = [a, b]; }
  }
  return best ?? [ids[0], ids[1]];
}

/**
 * Pick a single upcoming deck card (ELO-matched to `anchorId` when available)
 * that strictly respects `hardExclude` and softly avoids `softExclude`.
 * Returns null if no company exists outside `hardExclude`.
 */
export function pickDeckCard(
  state: StoreState,
  _cohort: CohortId,
  anchorId: string | null,
  hardExclude: ReadonlySet<string>,
  softExclude?: Excludable,
): string | null {
  const all = Object.keys(state.companies);
  const strictPool = all.filter(id => !hardExclude.has(id));
  if (strictPool.length === 0) return null;

  const soft = toExcludeSet(softExclude);
  const preferredPool = strictPool.filter(id => !soft.has(id));
  const ids = preferredPool.length >= 1 ? preferredPool : strictPool;

  const anchor = anchorId ? state.companies[anchorId] : null;
  let best: string | null = null;
  let bestScore = -Infinity;
  const samples = Math.min(12, Math.max(ids.length, 1));
  for (let i = 0; i < samples; i++) {
    const id = ids[Math.floor(Math.random() * ids.length)];
    const c = state.companies[id];
    const diff = anchor ? Math.abs(anchor.elo - c.elo) : 0;
    const undervote = -votePenalty(c.votes);
    const score = -diff + undervote + Math.random() * 200;
    if (score > bestScore) { bestScore = score; best = id; }
  }
  return best ?? ids[0];
}

/**
 * Build a `DeckPickers` adapter backed by `state` + soft recently-seen exclusion.
 */
export function createStoreDeckPickers(
  state: StoreState,
  cohort: CohortId,
  softExclude?: Excludable,
): DeckPickers {
  return {
    pickPair: (hardExclude) => pickDeckPair(state, cohort, hardExclude, softExclude),
    pickOne: (anchorId, hardExclude) => pickDeckCard(state, cohort, anchorId, hardExclude, softExclude),
  };
}

export function useStore() {
  const [state, setState] = useState<StoreState>(emptyState);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // Initial fetch + realtime subscription
  useEffect(() => {
    let cancelled = false;

    async function load() {
      const [companiesRes, sectorsRes] = await Promise.all([
        supabase
          .from('companies')
          .select('id, name, tagline, logo_url, website_url, elo, starting_elo, votes, wins, losses, delta_24h, games, index_se, stage, hq_city, founded_year, employee_count, employee_band, valuation, work_policy, core_focus, description, funding_summary, company_sectors(sector_id)')
          .order('elo', { ascending: false }),
        supabase.from('sectors').select('id, label, tint, fg'),
      ]);

      if (cancelled) return;
      if (companiesRes.error) { console.error('load companies failed', companiesRes.error); return; }

      const companies: Record<string, CompanyState> = {};
      for (const row of (companiesRes.data ?? []) as CompanyRow[]) {
        companies[row.id] = rowToState(row);
      }
      recomputeRanks(companies, {});

      const totalVotes = Object.values(companies).reduce((s, c) => s + c.votes, 0) / 2;
      const userVotes = Number(localStorage.getItem(USER_VOTES_KEY) ?? 0);
      const sectors = (sectorsRes.data ?? []) as { id: string; label: string; tint: string; fg: string }[];

      const base: StoreState = {
        companies, sectors, totalVotes: Math.round(totalVotes), userVotes,
        history: [], loaded: false, initialPair: null, initialDeck: null,
      };

      // Pick the opening matchup + 2 pre-queued stacked cards per side so all
      // 6 logos and brand palettes join the priority preload before first paint.
      // Honor /?company=<id> deep-links on initial load so the seeded matchup is
      // preloaded directly with zero flash.
      const requestedCompanyId =
        typeof window !== 'undefined' && window.location.pathname === '/'
          ? new URLSearchParams(window.location.search).get('company')?.trim() || null
          : null;
      const storePickers = createStoreDeckPickers(base, 'all');
      const seededDeck =
        requestedCompanyId && base.companies[requestedCompanyId]
          ? createSeededVoteDeck(requestedCompanyId, storePickers)
          : null;
      const initialDeck = seededDeck ?? createVoteDeck(storePickers);
      const initialPair = initialDeck?.active ?? pickFreshPair(base, 'all');

      // Preload only what the user sees first — the top 20 rows + all visible
      // opening deck cards (active pair + 2 queued behind each side) — before
      // painting. The rest of the ~150 logos stream in the background.
      const byElo = Object.values(companies).sort((a, b) => b.elo - a.elo);
      const allUrls = byElo.map(c => c.logoUrl).filter((u): u is string => !!u);
      const deckIds = initialDeck ? [...getDeckVisibleIds(initialDeck)] : (initialPair ?? []);
      const deckUrls = deckIds
        .map(id => companies[id]?.logoUrl)
        .filter((u): u is string => !!u);
      const priority = new Set([...allUrls.slice(0, 20), ...deckUrls]);
      await Promise.all([
        preloadImages([...priority]),
        ...deckIds.map(id => {
          const c = companies[id];
          return c ? preloadLogoPalette(c.id, c.logoUrl) : Promise.resolve();
        }),
      ]);
      if (cancelled) return;

      setState({ ...base, loaded: true, initialPair, initialDeck });

      // Warm the remaining logos without blocking first paint.
      void preloadImages(allUrls.filter(u => !priority.has(u)));
    }

    load();

    // Realtime: any company UPDATE refreshes that row in local state.
    // IMPORTANT: this handler only updates display data — it must NOT reset gauntlet
    // state in Shell. Champion identity is keyed by id in Shell, so only ratings refresh.
    const channel = supabase
      .channel('companies-stream')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'companies' },
        (payload) => {
          const next = payload.new as Partial<CompanyRow> & { id: string };
          setState(prev => {
            const existing = prev.companies[next.id];
            if (!existing) return prev;
            const prevRanks = Object.fromEntries(
              Object.values(prev.companies).map(c => [c.id, c.rank])
            );
            const companies = { ...prev.companies };
            companies[next.id] = {
              ...existing,
              elo:       next.elo       != null ? Number(next.elo)       : existing.elo,
              votes:     next.votes     != null ? next.votes             : existing.votes,
              wins:      next.wins      != null ? next.wins              : existing.wins,
              losses:    next.losses    != null ? next.losses            : existing.losses,
              delta24h:  next.delta_24h != null ? Number(next.delta_24h) : existing.delta24h,
              games:          next.games           != null ? next.games                  : existing.games,
              indexSe:        next.index_se        != null ? Number(next.index_se)       : existing.indexSe,
              stage:          next.stage           !== undefined ? next.stage            : existing.stage,
              hqCity:         next.hq_city         !== undefined ? next.hq_city          : existing.hqCity,
              foundedYear:    next.founded_year    !== undefined ? next.founded_year     : existing.foundedYear,
              employeeCount:  next.employee_count  !== undefined ? next.employee_count   : existing.employeeCount,
              employeeBand:   next.employee_band   !== undefined ? next.employee_band    : existing.employeeBand,
              valuation:      next.valuation       !== undefined ? next.valuation        : existing.valuation,
              workPolicy:     next.work_policy     !== undefined ? next.work_policy      : existing.workPolicy,
              coreFocus:      next.core_focus      !== undefined ? next.core_focus       : existing.coreFocus,
              description:    next.description     !== undefined ? next.description      : existing.description,
              fundingSummary: next.funding_summary !== undefined ? next.funding_summary  : existing.fundingSummary,
            };
            recomputeRanks(companies, prevRanks);
            const totalVotes = Math.round(
              Object.values(companies).reduce((s, c) => s + c.votes, 0) / 2
            );
            return { ...prev, companies, totalVotes };
          });
        }
      )
      .subscribe();
    channelRef.current = channel;

    return () => {
      cancelled = true;
      channel.unsubscribe();
    };
  }, []);

  const vote = useCallback(async (winnerId: string, loserId: string, source?: VoteSource) => {
    // Local feedback only. The board no longer moves per vote — companies.elo is
    // recomputed hourly from the vote log (recompute_rankings), and the realtime
    // subscription delivers that batch.
    setState(prev => {
      const w = prev.companies[winnerId];
      const l = prev.companies[loserId];
      if (!w || !l) return prev;
      const userVotes = prev.userVotes + 1;
      try { localStorage.setItem(USER_VOTES_KEY, String(userVotes)); } catch {}
      return {
        ...prev,
        totalVotes: prev.totalVotes + 1,
        userVotes,
        history: [{ winner: winnerId, loser: loserId, delta: 0, ts: Date.now() }, ...prev.history].slice(0, 50),
      };
    });

    try {
      const res = await fetch('/api/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          winnerId,
          loserId,
          cohort: 'all',
          sessionId: getSessionId(),
          source: source ?? null,
        }),
      });
      if (!res.ok) console.error('vote failed', res.status);
    } catch (e) {
      console.error('vote request failed', e);
    }
  }, []);

  const reset = useCallback(() => {
    // Client-side reset only — DB is the source of truth and is not wiped here.
    try { localStorage.removeItem(USER_VOTES_KEY); } catch {}
    setState(prev => ({ ...prev, userVotes: 0, history: [] }));
  }, []);

  return { state, vote, reset };
}
