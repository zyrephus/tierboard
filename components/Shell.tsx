'use client';

import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useStore, createStoreDeckPickers, preloadDeckVisuals } from '@/lib/store';
import { SectorsProvider } from '@/lib/sectors-context';
import { CohortPicker } from './CohortPicker';
import {
  createVoteDeck,
  createSeededVoteDeck,
  promoteVoteDeckOnPick,
  promoteVoteDeckOnSkip,
  skipGauntlet,
} from '@/lib/gauntlet';
import type { GauntletState, VoteDeck, VoteSource } from '@/lib/gauntlet';
import type { CohortId, StoreState } from '@/lib/types';
import type { RangeKey } from '@/lib/chart';

interface ShellValue {
  state: StoreState;
  vote: (winnerId: string, loserId: string, source?: VoteSource) => void;
  cohort: CohortId;
  // Persistent view state — survives route navigation because Shell lives in
  // the root layout and never unmounts. Screens read these instead of
  // re-deriving on mount, so the matchup, chart selection, and reveal animation
  // don't reset every time you switch tabs.
  votePair: [string, string] | null;
  voteDeck: VoteDeck | null;
  nextVotePair: () => void;
  onVotePick: (winnerId: string) => void;
  seedVoteCompany: (companyId: string) => boolean;
  gauntlet: GauntletState;
  chartSelected: string[] | null;
  setChartSelected: (ids: string[]) => void;
  chartRange: RangeKey;
  setChartRange: (r: RangeKey) => void;
  leaderboardRevealed: boolean;
  markLeaderboardRevealed: () => void;
}

const ShellContext = createContext<ShellValue | null>(null);

export function useShell() {
  const value = useContext(ShellContext);
  if (!value) throw new Error('useShell must be used within Shell');
  return value;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { state, vote } = useStore();
  const [cohort, setCohort] = useState<CohortId>('all');
  const pathname = usePathname();

  // ── Persistent view state (see ShellValue) ──────────────────────────────
  const [voteDeck, setVoteDeck] = useState<VoteDeck | null>(null);
  const [gauntlet, setGauntlet] = useState<GauntletState>({ championId: null, streak: 0 });
  const [chartSelected, setChartSelected] = useState<string[] | null>(null);
  const [chartRange, setChartRange] = useState<RangeKey>('1D');
  const [leaderboardRevealed, setLeaderboardRevealed] = useState(false);

  const votePair: [string, string] | null = voteDeck ? voteDeck.active : null;

  // Recently-shown company ids (most recent first) so the same companies don't
  // reappear a few rounds later. Kept in a ref so it doesn't trigger re-renders
  // and selection callbacks always read the latest value.
  const seenRef = useRef<string[]>([]);
  const RECENT_CAP = 12;
  const pushSeen = useCallback((...ids: (string | null | undefined)[]) => {
    const next = [...ids.filter((x): x is string => !!x), ...seenRef.current];
    seenRef.current = Array.from(new Set(next)).slice(0, RECENT_CAP);
  }, []);

  // Skip: promote the top queued card on both sides, clear champion, and replenish both stacks.
  const nextVotePair = useCallback(() => {
    const pickers = createStoreDeckPickers(state, cohort, seenRef.current);
    if (voteDeck) {
      const { deck, transition } = promoteVoteDeckOnSkip(voteDeck, pickers);
      setGauntlet({ championId: transition.champion, streak: transition.streak });
      setVoteDeck(deck);
      pushSeen(deck.active[0], deck.active[1]);
      void preloadDeckVisuals(state.companies, deck);
      return;
    }
    const transition = skipGauntlet();
    setGauntlet({ championId: transition.champion, streak: transition.streak });
    const deck = createVoteDeck(pickers);
    setVoteDeck(deck);
    if (deck) {
      pushSeen(deck.active[0], deck.active[1]);
      void preloadDeckVisuals(state.companies, deck);
    }
  }, [state, cohort, voteDeck, pushSeen]);

  const markLeaderboardRevealed = useCallback(() => setLeaderboardRevealed(true), []);

  // Seed a fresh 6-unique-card deck with `companyId` on the left vs. an ELO-matched
  // challenger on the right (used for /?company=<id> deep-links).
  const seedVoteCompany = useCallback((companyId: string): boolean => {
    if (!state.companies[companyId]) return false;
    const pickers = createStoreDeckPickers(state, cohort, seenRef.current);
    const deck =
      createSeededVoteDeck(companyId, pickers) ??
      createSeededVoteDeck(companyId, createStoreDeckPickers(state, cohort));
    if (!deck) return false;
    setGauntlet({ championId: null, streak: 0 });
    seenRef.current = [deck.active[0], deck.active[1]];
    setVoteDeck(deck);
    void preloadDeckVisuals(state.companies, deck);
    return true;
  }, [state, cohort]);

  // Called by VoteScreen after a pick — advances gauntlet then promotes the losing side's deck
  // (or both sides when the reigning champion retires at STREAK_CAP).
  const onVotePick = useCallback((winnerId: string) => {
    if (!voteDeck) return;
    const loserId = voteDeck.active[0] === winnerId ? voteDeck.active[1] : voteDeck.active[0];
    const pickers = createStoreDeckPickers(state, cohort, seenRef.current);
    const { deck, transition } = promoteVoteDeckOnPick(voteDeck, gauntlet, winnerId, pickers);

    vote(winnerId, loserId, transition.source);
    setGauntlet({ championId: transition.champion, streak: transition.streak });
    setVoteDeck(deck);
    pushSeen(deck.active[0], deck.active[1]);
    void preloadDeckVisuals(state.companies, deck);
  }, [voteDeck, gauntlet, vote, state, cohort, pushSeen]);

  // Pick the first pre-queued deck once data loads, then keep it across navigation.
  useEffect(() => {
    if (!state.loaded) return;
    setVoteDeck(prev => {
      if (prev) return prev;
      // Use the deck picked at load time (all 6 logos & palettes are already preloaded);
      // fall back to a fresh deck only if it's somehow missing.
      const deck =
        state.initialDeck ??
        createVoteDeck(createStoreDeckPickers(state, cohort), { initialPair: state.initialPair });
      seenRef.current = deck ? [deck.active[0], deck.active[1]] : [];
      if (deck) void preloadDeckVisuals(state.companies, deck);
      return deck;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.loaded]);

  // Re-pick only when the cohort actually changes, not on the initial mount.
  const firstCohort = useRef(true);
  useEffect(() => {
    if (firstCohort.current) { firstCohort.current = false; return; }
    setGauntlet({ championId: null, streak: 0 });
    const deck = createVoteDeck(createStoreDeckPickers(state, cohort));
    seenRef.current = deck ? [deck.active[0], deck.active[1]] : [];
    setVoteDeck(deck);
    if (deck) void preloadDeckVisuals(state.companies, deck);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cohort]);

  // Track the active tab's box so the pill can slide between tabs. Until this
  // measures (SSR, first paint), `.tab.active` paints the pill on its own.
  const tabsRef = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    const measure = () => {
      const active = tabsRef.current?.querySelector<HTMLElement>('.tab.active');
      setPill(active ? { left: active.offsetLeft, width: active.offsetWidth } : null);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [pathname]);

  return (
    <SectorsProvider sectors={state.sectors}>
    <ShellContext.Provider value={{
      state, vote, cohort,
      votePair, voteDeck, nextVotePair, onVotePick, seedVoteCompany, gauntlet,
      chartSelected, setChartSelected,
      chartRange, setChartRange,
      leaderboardRevealed, markLeaderboardRevealed,
    }}>
    <div className="app">
      {/* Topbar */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <span className="brand-mark-inner" />
          </div>
          <span className="brand-name">TierBoard</span>
          <span className="brand-tag">/ tech prestige, voted</span>
        </div>
        <nav className={`tabs ${pill ? 'has-pill' : ''}`} ref={tabsRef}>
          {pill && <span className="tab-pill" style={{ transform: `translateX(${pill.left}px)`, width: pill.width }} />}
          <Link href="/" className={`tab ${pathname === '/' ? 'active' : ''}`}>
            <span className="tab-num">00</span>
            <span>Vote</span>
          </Link>
          <Link href="/board" className={`tab ${pathname === '/board' ? 'active' : ''}`}>
            <span className="tab-num">01</span>
            <span>Board</span>
          </Link>
          <Link href="/chart" className={`tab ${pathname === '/chart' ? 'active' : ''}`}>
            <span className="tab-num">02</span>
            <span>Chart</span>
          </Link>
        </nav>
        <div className="topbar-right">
          <CohortPicker cohort={cohort} setCohort={setCohort} />
        </div>
      </header>

      {/* Main content */}
      <main className="main">{children}</main>

      {/* Status bar */}
      <footer className="statusbar">
        <div className="status-legal">
          <Link href="/about">About</Link>
          <span className="dot">·</span>
          <Link href="/methodology">How rankings work</Link>
          <span className="dot">·</span>
          <Link href="/privacy">Privacy</Link>
          <span className="dot">·</span>
          <Link href="/terms">Terms</Link>
          <span className="dot">·</span>
          <span>© {new Date().getFullYear()} TierBoard</span>
        </div>
      </footer>
    </div>
    </ShellContext.Provider>
    </SectorsProvider>
  );
}
