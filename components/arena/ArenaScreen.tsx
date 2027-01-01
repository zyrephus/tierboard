'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { CollectibleCompanyCard } from '@/components/CollectibleCompanyCard';
import { Logo } from '@/components/Logo';
import { useShell } from '@/components/Shell';
import { useSectors } from '@/lib/sectors-context';
import { tierFor } from '@/lib/tier';
import { winProbability } from '@/lib/company';
import { advanceGauntlet, skipGauntlet, STREAK_CAP } from '@/lib/gauntlet';
import type { GauntletState } from '@/lib/gauntlet';
import {
  computeAchievedStreak,
  evaluateVoteOutcome,
  findArenaMode,
  getArenaModeStats,
  getArenaModes,
  getArenaPool,
  isEditableEventTarget,
  pickArenaChallenger,
  pickArenaFreshPair,
  readArenaStats,
  recordArenaVoteStat,
  type ArenaMode,
  type ArenaStatsMap,
  type VoteOutcomeSummary,
} from '@/lib/arena';
import type { CompanyState } from '@/lib/types';
import styles from './arena.module.css';

interface ArenaScreenProps {
  modeId: string;
}

interface LastArenaResult {
  winner: CompanyState;
  loser: CompanyState;
  outcome: VoteOutcomeSummary;
  retired: boolean;
  achievedStreak: number;
}

const ADVANCE_MS = 380;
const COOLDOWN_MS = 2000;
const RECENT_CAP = 12;

function ArenaCardSkeleton() {
  return (
    <div className={styles.cardSlot} aria-hidden="true">
      <div className="cc-stage cc-stage--vote">
        <div className="company-card--skeleton">
          <div className="cc-bezel" />
          <div className="cc-body">
            <div className="cc-head-row">
              <div className="cc-title-group">
                <div className="skeleton skeleton--dark" style={{ width: '72%', height: 24, borderRadius: 6 }} />
                <div className="cc-sectors">
                  <div className="skeleton skeleton--dark" style={{ width: 64, height: 20, borderRadius: 4 }} />
                </div>
              </div>
              <div className="skeleton skeleton--dark" style={{ width: 60, height: 60, borderRadius: 10 }} />
            </div>
            <div className="cc-skeleton-lines">
              <div className="skeleton skeleton--dark" style={{ width: '94%', height: 14 }} />
              <div className="skeleton skeleton--dark" style={{ width: '78%', height: 14 }} />
            </div>
            <div className="cc-meta-footer">
              <div className="cc-meta-cell cc-meta-cell--full">
                <div className="skeleton skeleton--dark" style={{ width: 38, height: 9 }} />
                <div className="skeleton skeleton--dark" style={{ width: '50%', height: 15, marginTop: 2 }} />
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
      <div className={styles.cardLink} style={{ pointerEvents: 'none' }}>
        <span className="skeleton" style={{ width: 124, height: 10, display: 'inline-block', verticalAlign: 'middle' }} />
      </div>
    </div>
  );
}

export function ArenaScreen({ modeId }: ArenaScreenProps) {
  const { state, vote } = useShell();
  const sectors = useSectors();

  const decodedModeId = useMemo(() => {
    try {
      return decodeURIComponent(modeId);
    } catch {
      return modeId;
    }
  }, [modeId]);

  const allModes = useMemo(() => getArenaModes(sectors), [sectors]);
  const arenaMode = useMemo(() => findArenaMode(decodedModeId, sectors), [decodedModeId, sectors]);

  const pool = useMemo<CompanyState[]>(
    () => (arenaMode ? getArenaPool(arenaMode, state.companies, tierFor) : []),
    [arenaMode, state.companies],
  );

  // Switcher chips: curated modes + active sector arenas (always keeping current mode visible).
  const switcherModes = useMemo<{ mode: ArenaMode; count: number }[]>(() => {
    const entries = allModes.map(m => ({
      mode: m,
      count: getArenaPool(m, state.companies, tierFor).length,
    }));
    const kept = entries.filter(
      e => e.mode.category === 'featured' || e.count >= 2 || (arenaMode && e.mode.id === arenaMode.id),
    );
    return kept;
  }, [allModes, state.companies, arenaMode]);

  const activeAlternatives = useMemo(
    () =>
      switcherModes
        .filter(e => e.count >= 2 && e.mode.id !== arenaMode?.id)
        .slice(0, 4),
    [switcherModes, arenaMode],
  );

  const [pair, setPair] = useState<[string, string] | null>(null);
  const [gauntlet, setGauntlet] = useState<GauntletState>({ championId: null, streak: 0 });
  const [picked, setPicked] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(false);
  const [lastResult, setLastResult] = useState<LastArenaResult | null>(null);
  const [stats, setStats] = useState<ArenaStatsMap>({});
  const [copied, setCopied] = useState(false);

  const seenRef = useRef<string[]>([]);
  const switcherRailRef = useRef<HTMLElement | null>(null);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (cooldownTimerRef.current) {
      clearTimeout(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
  }, []);

  const pushSeen = useCallback((...ids: (string | null | undefined)[]) => {
    const next = [...ids.filter((x): x is string => Boolean(x)), ...seenRef.current];
    seenRef.current = Array.from(new Set(next)).slice(0, RECENT_CAP);
  }, []);

  // Hydrate stats from localStorage on mount & mode switch.
  useEffect(() => {
    setStats(readArenaStats());
  }, [arenaMode?.id]);

  // Keep the active switcher chip visible inside the horizontally scrollable rail.
  useEffect(() => {
    const rail = switcherRailRef.current;
    if (!rail) return;
    const activeChip = rail.querySelector<HTMLElement>('[aria-current="page"]');
    if (activeChip && typeof activeChip.scrollIntoView === 'function') {
      activeChip.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  }, [arenaMode?.id, state.loaded]);

  // Cleanup timers on unmount.
  useEffect(() => {
    return () => {
      clearTimers();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [clearTimers]);

  // Reset gauntlet and draw opening matchup whenever the active mode changes or data loads.
  const poolKey = useMemo(() => pool.map(c => c.id).join(','), [pool]);
  const currentModeId = arenaMode?.id ?? null;

  useEffect(() => {
    clearTimers();
    setPicked(null);
    setCooldown(false);
    setLastResult(null);
    setGauntlet({ championId: null, streak: 0 });
    seenRef.current = [];

    if (!state.loaded || !currentModeId || pool.length < 2) {
      setPair(null);
      return;
    }

    const opening = pickArenaFreshPair(pool);
    setPair(opening);
    if (opening) seenRef.current = [opening[0], opening[1]];
    // Re-run only when loaded state, mode identity, or pool membership changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.loaded, currentModeId, poolKey, clearTimers]);

  const onPick = useCallback(
    (winnerId: string) => {
      if (picked || cooldown || !pair || !arenaMode) return;
      const loserId = pair[0] === winnerId ? pair[1] : pair[0];
      const winner = state.companies[winnerId];
      const loser = state.companies[loserId];
      if (!winner || !loser) return;

      const transition = advanceGauntlet(gauntlet, winnerId, pair);
      const achievedStreak = computeAchievedStreak(gauntlet, winnerId);
      const prob = winProbability(winner.elo, loser.elo);
      const outcome = evaluateVoteOutcome(prob);
      const retired = transition.champion === null && transition.excludeId === winnerId;

      setPicked(winnerId);
      setCooldown(true);
      setLastResult({ winner, loser, outcome, retired, achievedStreak });

      // Record vote via Shell (uses /api/vote with 'gauntlet' | 'random' source) & local arena stats.
      vote(winnerId, loserId, transition.source);
      setStats(recordArenaVoteStat(arenaMode.id, achievedStreak));

      const currentPair = pair;
      advanceTimerRef.current = setTimeout(() => {
        advanceTimerRef.current = null;
        setGauntlet({ championId: transition.champion, streak: transition.streak });

        if (transition.champion === null) {
          const nextPair = pickArenaFreshPair(pool, [transition.excludeId, ...seenRef.current]);
          setPair(nextPair);
          if (nextPair) pushSeen(nextPair[0], nextPair[1]);
        } else {
          const challengerId = pickArenaChallenger(transition.champion, pool, seenRef.current);
          if (challengerId) {
            const champOnLeft = currentPair[0] === transition.champion;
            const nextPair: [string, string] = champOnLeft
              ? [transition.champion, challengerId]
              : [challengerId, transition.champion];
            setPair(nextPair);
            pushSeen(transition.champion, challengerId);
          } else {
            const nextPair = pickArenaFreshPair(pool, seenRef.current);
            setPair(nextPair);
            if (nextPair) pushSeen(nextPair[0], nextPair[1]);
          }
        }
        setPicked(null);
      }, ADVANCE_MS);

      cooldownTimerRef.current = setTimeout(() => {
        cooldownTimerRef.current = null;
        setCooldown(false);
      }, COOLDOWN_MS);
    },
    [picked, cooldown, pair, arenaMode, state.companies, gauntlet, vote, pool, pushSeen],
  );

  const onSkip = useCallback(() => {
    if (picked || cooldown || pool.length < 2) return;
    const transition = skipGauntlet();
    setGauntlet({ championId: transition.champion, streak: transition.streak });
    setLastResult(null);
    const nextPair = pickArenaFreshPair(pool, seenRef.current);
    setPair(nextPair);
    if (nextPair) pushSeen(nextPair[0], nextPair[1]);
  }, [picked, cooldown, pool, pushSeen]);

  // Keyboard shortcuts: ArrowLeft/1, ArrowRight/2, Space/s (ignoring editable inputs).
  useEffect(() => {
    if (!pair || !arenaMode) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableEventTarget(e.target)) return;

      if (e.key === 'ArrowLeft' || e.key === '1') {
        e.preventDefault();
        if (pair) onPick(pair[0]);
      } else if (e.key === 'ArrowRight' || e.key === '2') {
        e.preventDefault();
        if (pair) onPick(pair[1]);
      } else if (e.key === ' ' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        onSkip();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pair, arenaMode, onPick, onSkip]);

  const handleCopyLink = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const input = document.createElement('textarea');
        input.value = url;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    }
  }, []);

  // 1. Unknown mode fallback
  if (!arenaMode) {
    return (
      <div className={styles.room}>
        <section className={styles.stateCard} data-testid="arena-not-found">
          <span className={styles.eyebrow}>404 · Unknown Arena</span>
          <h1 className={styles.stateTitle}>Arena &ldquo;{decodedModeId}&rdquo; not found</h1>
          <p className={styles.stateCopy}>
            We couldn&apos;t find a curated tier gauntlet or sector arena matching that link. Pick an active arena from the directory below.
          </p>
          <div className={styles.stateLinks}>
            <Link href="/arena" className={styles.primaryBtn}>
              Back to all arenas
            </Link>
            <Link href="/arena/top-30" className={styles.secondaryBtn}>
              Top 30 Showdown
            </Link>
            <Link href="/arena/ai" className={styles.secondaryBtn}>
              AI Lab Arena
            </Link>
            <Link href="/arena/quant" className={styles.secondaryBtn}>
              Quant Arena
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const modeStats = getArenaModeStats(stats, arenaMode.id);
  const champion = gauntlet.championId ? state.companies[gauntlet.championId] : null;

  // Compact switcher bar shared across loading, sparse, and active states.
  const switcherBar = (
    <div className={styles.switcherBar}>
      <Link href="/arena" className={styles.backLink}>
        ← Arenas
      </Link>
      <nav ref={switcherRailRef} className={styles.switcherRail} aria-label="Switch arena mode">
        {switcherModes.map(({ mode, count }) => {
          const isCurrent = mode.id === arenaMode.id;
          return (
            <Link
              key={mode.id}
              href={`/arena/${mode.id}`}
              aria-current={isCurrent ? 'page' : undefined}
              className={`${styles.modeChip} ${isCurrent ? styles.modeChipActive : ''}`}
            >
              <span>{mode.shortTitle}</span>
              {state.loaded && <span className={styles.modeChipCount}>{count}</span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );

  // 2. Loading skeleton while companies hydrate
  if (!state.loaded) {
    return (
      <div className={styles.room}>
        {switcherBar}
        <div className={styles.roomHeader}>
          <div className={styles.roomTitleBlock}>
            <div className={styles.roomTagRow}>
              <span
                className={styles.modeBadge}
                style={{ background: arenaMode.accentTint, color: arenaMode.accentFg }}
              >
                {arenaMode.title}
              </span>
            </div>
            <h1 className={styles.roomPrompt}>{arenaMode.prompt}</h1>
          </div>
        </div>
        <div className={styles.matchup}>
          <ArenaCardSkeleton />
          <div className={styles.versus}>
            <div className={styles.versusLine} />
            <div className={styles.versusText}>VS</div>
            <div className={styles.versusLine} />
          </div>
          <ArenaCardSkeleton />
        </div>
      </div>
    );
  }

  // 3. Sparse pool (< 2 companies) editorial empty state
  if (pool.length < 2) {
    const solo = pool[0] ?? null;
    return (
      <div className={styles.room}>
        {switcherBar}
        <section className={styles.stateCard} data-testid="arena-sparse-empty">
          <div className={styles.roomTagRow}>
            <span
              className={styles.modeBadge}
              style={{ background: arenaMode.accentTint, color: arenaMode.accentFg }}
            >
              {arenaMode.title}
            </span>
            <span className={styles.roomPoolMeta}>
              {pool.length} {pool.length === 1 ? 'company' : 'companies'}
            </span>
          </div>
          <h1 className={styles.stateTitle}>Not enough contenders in {arenaMode.title} yet</h1>
          <p className={styles.stateCopy}>
            A head-to-head gauntlet needs at least 2 companies in the pool. Jump into another active arena below or browse the full directory.
          </p>

          {solo && (
            <Link href={`/company/${solo.id}`} className={styles.soloPreview}>
              <Logo company={solo} size={36} />
              <div style={{ minWidth: 0 }}>
                <div className={styles.soloName}>{solo.name}</div>
                <div className={styles.soloTag}>{solo.tagline}</div>
              </div>
            </Link>
          )}

          <div className={styles.stateLinks}>
            <Link href="/arena" className={styles.primaryBtn}>
              Browse all arenas
            </Link>
            {activeAlternatives.map(({ mode, count }) => (
              <Link key={mode.id} href={`/arena/${mode.id}`} className={styles.secondaryBtn}>
                {mode.shortTitle} ({count})
              </Link>
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (!pair) return null;

  const [leftId, rightId] = pair;
  const leftCompany = state.companies[leftId];
  const rightCompany = state.companies[rightId];
  if (!leftCompany || !rightCompany) return null;

  const locked = Boolean(picked || cooldown);

  return (
    <div className={styles.room} data-testid="arena-room" data-arena-mode={arenaMode.id}>
      {switcherBar}

      <header className={styles.roomHeader}>
        <div className={styles.roomTitleBlock}>
          <div className={styles.roomTagRow}>
            <span
              className={styles.modeBadge}
              style={{ background: arenaMode.accentTint, color: arenaMode.accentFg }}
            >
              {arenaMode.title}
            </span>
            <span className={styles.roomPoolMeta}>{pool.length} companies</span>
            {modeStats.votes > 0 && (
              <span className={styles.sessionInline}>
                · {modeStats.votes} voted
                {modeStats.bestStreak > 0 ? ` · best ♛ ${modeStats.bestStreak}` : ''}
              </span>
            )}
          </div>
          <h1 className={styles.roomPrompt}>{arenaMode.prompt}</h1>
        </div>

        <div className={styles.roomActions}>
          {champion && gauntlet.streak > 0 && (
            <div
              className={styles.streakPill}
              data-testid="arena-streak"
              aria-label={`${champion.name} is reigning champion with ${gauntlet.streak} wins`}
            >
              <span className={styles.streakCount}>♛ {gauntlet.streak}-0</span>
              <span className={styles.streakName}>{champion.name}</span>
            </div>
          )}

          <button
            type="button"
            className={`${styles.copyBtn} ${copied ? styles.copyBtnCopied : ''}`}
            onClick={handleCopyLink}
            aria-live="polite"
          >
            {copied ? 'Copied arena link' : 'Copy arena link'}
          </button>
        </div>
      </header>

      <div className={styles.matchup}>
        <div className={styles.cardSlot}>
          <CollectibleCompanyCard
            company={leftCompany}
            variant="vote"
            showTier={false}
            side="left"
            onSelect={() => onPick(leftId)}
            disabled={locked}
            picked={picked === leftId}
            dimmed={Boolean(picked && picked !== leftId)}
            isChampion={gauntlet.championId === leftId}
            className="company-card"
          />
          <Link href={`/company/${leftId}`} className={styles.cardLink}>
            Go to {leftCompany.name}&apos;s page
          </Link>
        </div>

        <div className={styles.versus} aria-hidden="true">
          <div className={styles.versusLine} />
          <div className={styles.versusText}>VS</div>
          <div className={styles.versusLine} />
        </div>

        <div className={styles.cardSlot}>
          <CollectibleCompanyCard
            company={rightCompany}
            variant="vote"
            showTier={false}
            side="right"
            onSelect={() => onPick(rightId)}
            disabled={locked}
            picked={picked === rightId}
            dimmed={Boolean(picked && picked !== rightId)}
            isChampion={gauntlet.championId === rightId}
            className="company-card"
          />
          <Link href={`/company/${rightId}`} className={styles.cardLink}>
            Go to {rightCompany.name}&apos;s page
          </Link>
        </div>
      </div>

      <div className={styles.roomFooter}>
        <div className={styles.footerControls}>
          <span className={`${styles.keyHint} ${styles.desktopKeyHint}`}>
            <kbd>←</kbd>
            <span>/</span>
            <kbd>1</kbd>
            <span>pick</span>
          </span>
          <button
            type="button"
            className={styles.skipBtn}
            onClick={onSkip}
            disabled={locked}
            data-testid="arena-skip"
          >
            <kbd className={styles.skipKbd}>space</kbd>
            <span>skip</span>
          </button>
          <span className={`${styles.keyHint} ${styles.desktopKeyHint}`}>
            <kbd>→</kbd>
            <span>/</span>
            <kbd>2</kbd>
            <span>pick</span>
          </span>
        </div>

        <div className={styles.readout} data-testid="arena-readout" aria-live="polite">
          {lastResult ? (
            <>
              <span className="result-arrow">↗</span>
              <span className={styles.readoutWinner}>{lastResult.winner.name}</span>
              <span>over {lastResult.loser.name}</span>
              <span className={styles.readoutProb}>
                ({lastResult.outcome.winnerPct}% expected)
              </span>
              {lastResult.outcome.isUpset && <span className={styles.badgeUpset}>UPSET</span>}
              {!lastResult.outcome.isUpset && lastResult.outcome.kind === 'coinflip' && (
                <span className={styles.badgeCoinflip}>CLOSE CALL</span>
              )}
              {!lastResult.outcome.isUpset && lastResult.outcome.kind === 'consensus' && (
                <span className={styles.badgeConsensus}>CONSENSUS</span>
              )}
              {lastResult.retired && (
                <span className={styles.badgeRetired}>♛ {STREAK_CAP}-0 RETIRED</span>
              )}
            </>
          ) : (
            <span className={styles.sessionInline}>
              Pick a card or use keyboard shortcuts
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
