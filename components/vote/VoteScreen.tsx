'use client';

import { useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import Link from 'next/link';
import { CompanyCard } from './CompanyCard';
import { useShell } from '@/components/Shell';
import { useCountUp } from '@/lib/useCountUp';
import { DECK_QUEUE_SIZE } from '@/lib/gauntlet';
import type { DeckSide } from '@/lib/gauntlet';
import type { StoreState, CompanyState, CohortId } from '@/lib/types';

interface VoteScreenProps {
  state: StoreState;
  cohort: CohortId;
}

interface LastResult {
  winner: CompanyState;
  loser: CompanyState;
  upset: boolean;
}

interface ExitingCard {
  token: number;
  side: DeckSide;
  company: CompanyState;
  wasDimmed: boolean;
}

const EXIT_ANIM_MS = 360;

function SkeletonCompanyCard({ side }: { side: DeckSide }) {
  return (
    <div className={`vote-deck vote-deck--${side}`} aria-hidden="true">
      <div className="vote-deck-slot vote-deck-slot--depth-2 vote-deck-slot--skeleton">
        <div className="cc-stage cc-stage--vote cc-stage--preview">
          <div className="company-card--skeleton company-card--skeleton-back" />
        </div>
      </div>
      <div className="vote-deck-slot vote-deck-slot--depth-1 vote-deck-slot--skeleton">
        <div className="cc-stage cc-stage--vote cc-stage--preview">
          <div className="company-card--skeleton company-card--skeleton-back" />
        </div>
      </div>
      <div className="vote-deck-slot vote-deck-slot--active">
        <div className="cc-stage cc-stage--vote">
          <div className="company-card--skeleton">
            <div className="cc-bezel" />
            <div className="cc-body">
              <div className="cc-head-row">
                <div className="cc-title-group">
                  <div className="skeleton skeleton--dark" style={{ width: '72%', height: 24, borderRadius: 6 }} />
                  <div className="cc-sectors">
                    <div className="skeleton skeleton--dark" style={{ width: 64, height: 20, borderRadius: 4 }} />
                    <div className="skeleton skeleton--dark" style={{ width: 52, height: 20, borderRadius: 4 }} />
                  </div>
                </div>
                <div className="skeleton skeleton--dark" style={{ width: 60, height: 60, borderRadius: 10 }} />
              </div>

              <div className="cc-skeleton-lines">
                <div className="skeleton skeleton--dark" style={{ width: '96%', height: 14 }} />
                <div className="skeleton skeleton--dark" style={{ width: '88%', height: 14 }} />
                <div className="skeleton skeleton--dark" style={{ width: '58%', height: 14 }} />
              </div>

              <div className="cc-meta-footer">
                <div className="cc-meta-cell cc-meta-cell--full">
                  <div className="skeleton skeleton--dark" style={{ width: 38, height: 9 }} />
                  <div className="skeleton skeleton--dark" style={{ width: '52%', height: 15, marginTop: 2 }} />
                </div>
                <div className="cc-meta-cell">
                  <div className="skeleton skeleton--dark" style={{ width: 48, height: 9 }} />
                  <div className="skeleton skeleton--dark" style={{ width: 42, height: 15, marginTop: 2 }} />
                </div>
                <div className="cc-meta-cell cc-meta-cell--right">
                  <div className="skeleton skeleton--dark" style={{ width: 38, height: 9 }} />
                  <div className="skeleton skeleton--dark" style={{ width: 54, height: 15, marginTop: 2 }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function VoteScreen({ state, cohort }: VoteScreenProps) {
  // The matchup deck and gauntlet state are held in Shell so they persist across navigation.
  // VoteScreen only owns transient interaction state (picked highlight, cooldown, exit animation).
  const { voteDeck, votePair: pair, nextVotePair, onVotePick, gauntlet } = useShell();
  const [picked, setPicked] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(false);
  const [lastResult, setLastResult] = useState<LastResult | null>(null);
  const [exitingCards, setExitingCards] = useState<ExitingCard[]>([]);
  const animatedTotalVotes = useCountUp(state.totalVotes, 700, { onceKey: 'tierboard:totalVotesSeen' });

  const prevActiveRef = useRef<[string, string] | null>(null);
  const lastPickedRef = useRef<string | null>(null);
  const exitTokenRef = useRef(0);
  const exitTimersRef = useRef<number[]>([]);

  const clearExitTimers = useCallback(() => {
    for (const id of exitTimersRef.current) window.clearTimeout(id);
    exitTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearExitTimers();
  }, [clearExitTimers]);

  // Spawn smooth slide-out overlays synchronously before paint whenever an active card
  // is replaced (pick, skip, or champion retirement). Preserves dimmed opacity for losers
  // and skips animation entirely under prefers-reduced-motion: reduce.
  useLayoutEffect(() => {
    if (!pair) {
      prevActiveRef.current = null;
      return;
    }

    const prev = prevActiveRef.current;
    prevActiveRef.current = pair;

    // First render or route return — no exit transition should fire.
    if (!prev) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const lastPicked = lastPickedRef.current;
    lastPickedRef.current = null;

    if (reducedMotion) return;

    const spawned: ExitingCard[] = [];
    if (prev[0] !== pair[0]) {
      const exitingCompany = state.companies[prev[0]];
      if (exitingCompany) {
        spawned.push({
          token: ++exitTokenRef.current,
          side: 'left',
          company: exitingCompany,
          wasDimmed: Boolean(lastPicked && lastPicked !== prev[0]),
        });
      }
    }
    if (prev[1] !== pair[1]) {
      const exitingCompany = state.companies[prev[1]];
      if (exitingCompany) {
        spawned.push({
          token: ++exitTokenRef.current,
          side: 'right',
          company: exitingCompany,
          wasDimmed: Boolean(lastPicked && lastPicked !== prev[1]),
        });
      }
    }

    if (spawned.length === 0) return;

    setExitingCards(curr => [...curr, ...spawned]);
    const tokens = new Set(spawned.map(s => s.token));
    const timer = window.setTimeout(() => {
      setExitingCards(curr => curr.filter(item => !tokens.has(item.token)));
      exitTimersRef.current = exitTimersRef.current.filter(id => id !== timer);
    }, EXIT_ANIM_MS);
    exitTimersRef.current.push(timer);
  }, [pair, state.companies]);

  // Clear the picked highlight whenever the matchup changes (next / cohort swap).
  // Cooldown is left to its own 2s timer so the input lock isn't cut short.
  useEffect(() => { setPicked(null); }, [pair]);

  const onPick = useCallback((winnerId: string) => {
    if (picked || cooldown || !pair) return;
    const loserId = pair[0] === winnerId ? pair[1] : pair[0];
    const w = state.companies[winnerId], l = state.companies[loserId];
    // Upset = winner had less than 40% win probability based on current Aura
    const pW = 1 / (1 + Math.pow(10, (l.elo - w.elo) / 400));
    setPicked(winnerId);
    lastPickedRef.current = winnerId;
    setCooldown(true);
    setLastResult({ winner: w, loser: l, upset: pW < 0.4 });
    // Smooth transition to the next pair, but input stays locked for 2s.
    setTimeout(() => { onVotePick(winnerId); }, 380);
    setTimeout(() => setCooldown(false), 2000);
  }, [pair, picked, cooldown, state, onVotePick]);

  const onSkip = useCallback(() => {
    if (picked || cooldown) return;
    lastPickedRef.current = null;
    setLastResult(null);
    nextVotePair();
  }, [picked, cooldown, nextVotePair]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft' || e.key === '1' || e.key === 'a') { e.preventDefault(); pair && onPick(pair[0]); }
      else if (e.key === 'ArrowRight' || e.key === '2' || e.key === 'l') { e.preventDefault(); pair && onPick(pair[1]); }
      else if (e.key === ' ' || e.key === 's') { e.preventDefault(); onSkip(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pair, onPick, onSkip]);

  const champion = gauntlet.championId ? state.companies[gauntlet.championId] : null;

  if (!pair || !voteDeck) {
    return (
      <div className="vote-screen">
        <div className="vote-header">
          <h1 className="vote-prompt">Would you rather work at</h1>
          <div className="vote-meta">
            <div className="meta-stat">
              <span className="skeleton" style={{ width: 64, height: 22 }} />
              <span className="meta-label">total votes</span>
            </div>
          </div>
        </div>
        <div className="matchup">
          <SkeletonCompanyCard side="left" />
          <div className="versus">
            <div className="versus-line" />
            <div className="versus-text">VS</div>
            <div className="versus-line" />
          </div>
          <SkeletonCompanyCard side="right" />
          <div className="company-link company-link--skeleton side-left" aria-hidden="true">
            <span className="skeleton" style={{ width: 132, height: 10, display: 'inline-block', verticalAlign: 'middle' }} />
          </div>
          <div className="company-link company-link--skeleton side-right" aria-hidden="true">
            <span className="skeleton" style={{ width: 132, height: 10, display: 'inline-block', verticalAlign: 'middle' }} />
          </div>
        </div>

        <div className="vote-footer" aria-hidden="true">
          <div className="footer-keys" style={{ opacity: 0.4 }}>
            <span className="key-hint"><kbd>←</kbd><span>pick</span></span>
            <span className="key-hint"><kbd>space</kbd><span>skip</span></span>
            <span className="key-hint"><kbd>→</kbd><span>pick</span></span>
          </div>
          <div className="vote-result" />
        </div>
      </div>
    );
  }

  const [aId, bId] = pair;
  const a = state.companies[aId];
  const b = state.companies[bId];

  const renderDeck = (side: DeckSide, activeId: string, queueIds: string[]) => {
    // Render back-to-front (depth 2 -> depth 1 -> active 0) keyed by company id so
    // promoting cards never unmount or detach their DOM wrapper and transition smoothly.
    const previewSlots = queueIds
      .slice(0, DECK_QUEUE_SIZE)
      .map((id, idx) => ({ id, depth: (idx + 1) as 1 | 2 }))
      .filter(slot => Boolean(state.companies[slot.id]))
      .reverse();

    const activeCompany = state.companies[activeId];
    const sideExiting = exitingCards.filter(item => item.side === side);

    return (
      <div className={`vote-deck vote-deck--${side}`} data-deck-side={side}>
        {previewSlots.map(({ id, depth }) => {
          const queuedCompany = state.companies[id];
          return (
            <div
              key={id}
              className={`vote-deck-slot vote-deck-slot--preview vote-deck-slot--depth-${depth}`}
              data-deck-side={side}
              data-deck-slot={String(depth)}
              data-company-id={id}
              aria-hidden="true"
            >
              <CompanyCard
                company={queuedCompany}
                cohort={cohort}
                side={side}
                picked={false}
                dimmed={false}
                useWebGL={false}
                interactive={false}
              />
            </div>
          );
        })}

        {activeCompany && (
          <div
            key={activeId}
            className="vote-deck-slot vote-deck-slot--active"
            data-deck-side={side}
            data-deck-slot="0"
            data-company-id={activeId}
          >
            <CompanyCard
              company={activeCompany}
              cohort={cohort}
              side={side}
              onClick={() => onPick(activeId)}
              picked={picked === activeId}
              dimmed={!!picked && picked !== activeId}
              isChampion={gauntlet.championId === activeId}
              useWebGL
              interactive
            />
          </div>
        )}

        {sideExiting.map(entry => (
          <div
            key={`exit-${entry.token}`}
            className={`vote-deck-slot vote-deck-slot--exit${entry.wasDimmed ? ' vote-deck-slot--exit-dimmed' : ''}`}
            data-deck-side={side}
            data-deck-slot="exit"
            data-company-id={entry.company.id}
            aria-hidden="true"
          >
            <CompanyCard
              company={entry.company}
              cohort={cohort}
              side={side}
              picked={false}
              dimmed={false}
              useWebGL={false}
              interactive={false}
            />
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="vote-screen">
      <div className="vote-header">
        <h1 className="vote-prompt">Would you rather work at</h1>
        <div className="vote-meta">
          {champion && gauntlet.streak > 0 && (
            <div className="meta-stat meta-streak" aria-label={`${champion.name} is reigning champion with ${gauntlet.streak} wins`}>
              <span className="meta-num streak-num">♛ {gauntlet.streak}-0</span>
              <span className="meta-label">{champion.name} reigning</span>
            </div>
          )}
          <div className="meta-stat">
            <span className="meta-num">{Math.round(animatedTotalVotes).toLocaleString()}</span>
            <span className="meta-label">total votes</span>
          </div>
        </div>
      </div>

      <div className="matchup">
        {renderDeck('left', aId, voteDeck.leftQueue)}
        <div className="versus">
          <div className="versus-line" />
          <div className="versus-text">VS</div>
          <div className="versus-line" />
        </div>
        {renderDeck('right', bId, voteDeck.rightQueue)}
        <Link href={`/company/${aId}`} className="company-link side-left">
          Go to {a.name}&apos;s page
        </Link>
        <Link href={`/company/${bId}`} className="company-link side-right">
          Go to {b.name}&apos;s page
        </Link>
      </div>

      <div className="vote-footer">
        <div className="footer-keys">
          <span className="key-hint"><kbd>←</kbd><span>pick</span></span>
          <span className="key-hint" onClick={!(picked || cooldown) ? onSkip : undefined} style={(picked || cooldown) ? {opacity: 0.4} : {cursor: 'pointer'}}><kbd>space</kbd><span>skip</span></span>
          <span className="key-hint"><kbd>→</kbd><span>pick</span></span>
        </div>
        <div className="vote-result">
          {lastResult && (
            <span className="result-line">
              <span className="result-arrow">↗</span>
              <strong>{lastResult.winner.name}</strong>
              {lastResult.upset && <span className="result-upset">UPSET</span>}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
