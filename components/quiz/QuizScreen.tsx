'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShell } from '@/components/Shell';
import { CollectibleCompanyCard } from '@/components/CollectibleCompanyCard';
import { TierEmblem } from '@/components/TierEmblem';
import { QuizResultCard } from './QuizResultCard';
import { tierFor } from '@/lib/tier';
import { winProbability } from '@/lib/company';
import {
  computeRankedOrder,
  countEligibleQuizPairs,
  defaultQuizStats,
  evaluateQuizPick,
  getDifficultyForStreak,
  loadQuizStats,
  pickQuizPair,
  pushRecentIds,
  recordQuizRoundStat,
  saveQuizStats,
  type QuizRoundResult,
  type QuizStats,
} from '@/lib/quiz';
import type { CompanyState } from '@/lib/types';
import styles from './quiz.module.css';

type QuizPhase = 'picking' | 'revealed' | 'results';

function SkeletonQuizCard() {
  return (
    <div className="cc-stage cc-stage--vote" aria-hidden="true">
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
            <div className="skeleton skeleton--dark" style={{ width: '94%', height: 14 }} />
            <div className="skeleton skeleton--dark" style={{ width: '82%', height: 14 }} />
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
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function QuizScreen() {
  const { state } = useShell();

  const [sameSectorOnly, setSameSectorOnly] = useState(false);
  const [phase, setPhase] = useState<QuizPhase>('picking');
  const [streak, setStreak] = useState(0);
  const [finalStreak, setFinalStreak] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);
  const [pair, setPair] = useState<[CompanyState, CompanyState] | null>(null);
  const [currentReveal, setCurrentReveal] = useState<QuizRoundResult | null>(null);
  const [rounds, setRounds] = useState<QuizRoundResult[]>([]);
  const [stats, setStats] = useState<QuizStats>(() => defaultQuizStats());

  const recentIdsRef = useRef<string[]>([]);
  const bestBeforeRunRef = useRef<number>(0);
  const initializedRef = useRef(false);

  // Hydrate persisted stats safely on the client after mount
  useEffect(() => {
    const loaded = loadQuizStats();
    setStats(loaded);
    bestBeforeRunRef.current = loaded.bestStreak;
  }, []);

  const ranks = useMemo(
    () => computeRankedOrder(state.companies),
    [state.companies],
  );

  const hasSameSectorMode = useMemo(
    () => countEligibleQuizPairs(state.companies, true) > 0,
    [state.companies],
  );

  const drawNextPair = useCallback(
    (nextStreak: number, sectorMode: boolean, resetHistory = false) => {
      const recent = resetHistory ? [] : recentIdsRef.current;
      const next = pickQuizPair(state.companies, {
        streak: nextStreak,
        recentIds: recent,
        sameSectorOnly: sectorMode,
      });
      if (next) {
        recentIdsRef.current = pushRecentIds(recent, [next[0].id, next[1].id]);
      }
      setPair(next);
      return next;
    },
    [state.companies],
  );

  // Draw the initial matchup once store data finishes loading
  useEffect(() => {
    if (!state.loaded || initializedRef.current) return;
    initializedRef.current = true;
    drawNextPair(0, sameSectorOnly, true);
  }, [state.loaded, drawNextPair, sameSectorOnly]);

  const handlePick = useCallback(
    (pickedId: string) => {
      if (phase !== 'picking' || !pair) return;
      const roundNum = rounds.length + 1;
      const result = evaluateQuizPick(pair, pickedId, roundNum, streak);
      const nextStreak = result.correct ? streak + 1 : 0;

      // Compute consensus percentages using lib/company's winProbability() directly
      const pctA = Math.round(winProbability(pair[0].elo, pair[1].elo) * 100);
      const enriched: QuizRoundResult = {
        ...result,
        pctA,
        pctB: 100 - pctA,
      };

      const updatedStats = recordQuizRoundStat(stats, enriched.correct, nextStreak);
      saveQuizStats(updatedStats);
      setStats(updatedStats);

      if (enriched.correct) {
        setStreak(nextStreak);
        if (nextStreak > bestBeforeRunRef.current) {
          setIsNewBest(true);
        }
      } else {
        setFinalStreak(streak);
        setStreak(0);
      }

      setCurrentReveal(enriched);
      setRounds(prev => [...prev, enriched]);
      setPhase('revealed');
    },
    [phase, pair, rounds.length, streak, stats],
  );

  const handleAdvance = useCallback(() => {
    if (phase !== 'revealed' || !currentReveal) return;
    if (currentReveal.correct) {
      setCurrentReveal(null);
      setPhase('picking');
      drawNextPair(streak, sameSectorOnly, false);
    } else {
      setPhase('results');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [phase, currentReveal, streak, sameSectorOnly, drawNextPair]);

  const handlePlayAgain = useCallback(() => {
    bestBeforeRunRef.current = stats.bestStreak;
    setStreak(0);
    setFinalStreak(0);
    setIsNewBest(false);
    setRounds([]);
    setCurrentReveal(null);
    setPhase('picking');
    drawNextPair(0, sameSectorOnly, false);
  }, [stats.bestStreak, sameSectorOnly, drawNextPair]);

  const handleToggleSameSector = useCallback(() => {
    if (!hasSameSectorMode) return;
    const nextMode = !sameSectorOnly;
    setSameSectorOnly(nextMode);
    bestBeforeRunRef.current = stats.bestStreak;
    setStreak(0);
    setFinalStreak(0);
    setIsNewBest(false);
    setRounds([]);
    setCurrentReveal(null);
    setPhase('picking');
    drawNextPair(0, nextMode, false);
  }, [hasSameSectorMode, sameSectorOnly, stats.bestStreak, drawNextPair]);

  // Keyboard shortcuts:
  // Picking: ArrowLeft/1 (left), ArrowRight/2 (right)
  // Revealed: Space/Enter (advance)
  // Results: R (play again)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (phase === 'picking' && pair) {
        if (e.key === 'ArrowLeft' || e.key === '1') {
          e.preventDefault();
          handlePick(pair[0].id);
        } else if (e.key === 'ArrowRight' || e.key === '2') {
          e.preventDefault();
          handlePick(pair[1].id);
        }
        return;
      }

      if (phase === 'revealed') {
        if (e.key === ' ' || e.key === 'Enter') {
          const el = e.target instanceof HTMLElement ? e.target : null;
          // Allow focused links or the Same-Sector toggle to handle Enter/Space natively
          if (el?.closest('a') || el?.getAttribute('role') === 'switch') return;
          e.preventDefault();
          handleAdvance();
        }
        return;
      }

      if (phase === 'results') {
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          handlePlayAgain();
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, pair, handlePick, handleAdvance, handlePlayAgain]);

  const activeStreakForBand =
    phase === 'results'
      ? finalStreak
      : phase === 'revealed' && currentReveal
        ? (currentReveal.correct ? streak - 1 : finalStreak)
        : streak;
  const difficulty = getDifficultyForStreak(Math.max(0, activeStreakForBand));

  const bandClass = [
    styles.bandPill,
    difficulty.band === 'easy'
      ? styles.bandEasy
      : difficulty.band === 'medium'
        ? styles.bandMedium
        : styles.bandBrutal,
  ].join(' ');

  const displayStreak = phase === 'results' ? finalStreak : streak;

  // Loading skeleton before store loads
  if (!state.loaded) {
    return (
      <div className={styles.quizScreen}>
        <header className={styles.header}>
          <div className={styles.headerTop}>
            <div className={styles.titleBlock}>
              <div className={styles.eyebrowRow}>
                <span className={styles.eyebrow}>HIGHER OR LOWER</span>
              </div>
              <h1 className={styles.prompt}>Which company has higher community Aura?</h1>
            </div>
            <div className={styles.statsGroup}>
              <div className={styles.statItem}>
                <span className={styles.statNum}>0</span>
                <span className={styles.statLabel}>Streak</span>
              </div>
              <div className={styles.statDivider} />
              <div className={styles.statItem}>
                <span className={styles.statNum}>0</span>
                <span className={styles.statLabel}>Best</span>
              </div>
            </div>
          </div>
        </header>

        <div className={styles.matchup}>
          <div className={styles.cardColumn}>
            <SkeletonQuizCard />
          </div>
          <div className={styles.versus}>
            <div className={styles.versusLine} />
            <div className={styles.versusPill}>VS</div>
            <div className={styles.versusLine} />
          </div>
          <div className={styles.cardColumn}>
            <SkeletonQuizCard />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.quizScreen}>
      {/* Bright Editorial Header */}
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div className={styles.titleBlock}>
            <div className={styles.eyebrowRow}>
              <span className={styles.eyebrow}>HIGHER OR LOWER</span>
              <span className={bandClass} data-testid="quiz-difficulty-pill">
                <span className={styles.bandDot} aria-hidden="true" />
                {difficulty.label}
              </span>
            </div>
            <h1 className={styles.prompt}>Which company has higher community Aura?</h1>
          </div>

          <div className={styles.statsGroup}>
            <div className={styles.statItem} data-testid="quiz-streak-stat">
              <span
                className={`${styles.statNum} ${displayStreak > 0 ? styles.statNumActive : ''}`}
              >
                {displayStreak}
              </span>
              <span className={styles.statLabel}>Streak</span>
            </div>
            <div className={styles.statDivider} aria-hidden="true" />
            <div className={styles.statItem} data-testid="quiz-best-stat">
              <span className={styles.statNum}>{stats.bestStreak}</span>
              <span className={styles.statLabel}>Personal Best</span>
            </div>
          </div>
        </div>

        <div className={styles.controlsRow}>
          <div className={styles.controlsLeft}>
            <button
              type="button"
              role="switch"
              aria-checked={sameSectorOnly}
              disabled={!hasSameSectorMode}
              onClick={handleToggleSameSector}
              className={`${styles.modeToggle} ${sameSectorOnly ? styles.modeToggleActive : ''}`}
              data-testid="quiz-same-sector-toggle"
            >
              <span>Same-Sector Hard Mode</span>
              <span className={styles.switchTrack} aria-hidden="true">
                <span className={styles.switchThumb} />
              </span>
            </button>
            <span className={styles.bandHint}>
              {difficulty.minGap}–{difficulty.maxGap} Aura gap
            </span>
          </div>

          {rounds.length > 0 && phase !== 'results' && (
            <div className={styles.trailStrip} aria-label="Current run trail" data-testid="quiz-live-trail">
              <span className={styles.trailLabel}>Run</span>
              {rounds.slice(-10).map(r => (
                <span
                  key={r.round}
                  className={`${styles.trailDot} ${
                    r.correct ? styles.trailDotCorrect : styles.trailDotMiss
                  }`}
                  title={`Round ${r.round}: ${r.correct ? 'Correct' : 'Miss'}`}
                >
                  {r.correct ? '✓' : '✗'}
                </span>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Main Stage: Results Card OR Active Matchup */}
      {phase === 'results' && currentReveal ? (
        <QuizResultCard
          finalStreak={finalStreak}
          isNewBest={isNewBest}
          stats={stats}
          rounds={rounds}
          endedRound={currentReveal}
          ranks={ranks}
          sameSectorOnly={sameSectorOnly}
          onPlayAgain={handlePlayAgain}
        />
      ) : !pair ? (
        <div className={styles.emptyState}>
          <h2 className={styles.emptyTitle}>Not enough ranked matchups</h2>
          <p className={styles.emptyDesc}>
            {sameSectorOnly
              ? 'There are no unequal-Aura pairs sharing a sector right now. Switch back to standard mode to play.'
              : 'At least two ranked companies with distinct Aura scores are required to start a quiz round.'}
          </p>
          {sameSectorOnly && (
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={handleToggleSameSector}
            >
              Switch to Standard Mode
            </button>
          )}
        </div>
      ) : (
        <>
          <div className={styles.matchup} data-phase={phase}>
            {pair.map((company, idx) => {
              const side = idx === 0 ? 'left' : 'right';
              const isRevealed = phase === 'revealed' && currentReveal != null;
              const isHigher = isRevealed && currentReveal.winnerId === company.id;
              const isPicked = isRevealed && currentReveal.pickedId === company.id;
              const isMissPick = isPicked && !currentReveal.correct;
              const isDimmed = isRevealed && !isHigher && !isPicked;

              const rank = ranks[company.id] ?? company.rank ?? 1;
              const consensusPct = isRevealed
                ? idx === 0
                  ? currentReveal.pctA
                  : currentReveal.pctB
                : 50;

              return (
                <Fragment key={company.id}>
                  <div className={styles.cardColumn} data-testid={`quiz-card-col-${side}`}>
                    <CollectibleCompanyCard
                      company={company}
                      variant="vote"
                      showTier={false}
                      side={side}
                      onSelect={() => handlePick(company.id)}
                      disabled={isRevealed}
                      picked={isPicked || isHigher}
                      dimmed={isDimmed}
                      ariaLabel={`Pick ${company.name} as higher Aura`}
                    />

                    {/* Post-pick reveal badge — NEVER rendered before picking */}
                    {isRevealed && (
                      <div
                        className={`${styles.revealPanel} ${
                          isHigher
                            ? styles.revealPanelWinner
                            : isMissPick
                              ? styles.revealPanelMiss
                              : ''
                        }`}
                        data-testid={`quiz-reveal-${side}`}
                      >
                        <div className={styles.revealTop}>
                          <div className={styles.revealRankGroup}>
                            <TierEmblem tier={tierFor(rank)} size={26} />
                            <span className={styles.revealRank}>#{rank}</span>
                          </div>
                          <div className={styles.revealAura}>
                            <span className={styles.revealAuraNum}>
                              {Math.round(company.elo).toLocaleString()}
                            </span>
                            <span className={styles.revealAuraLabel}>Aura</span>
                          </div>
                        </div>

                        <div className={styles.consensusRow}>
                          <div className={styles.consensusHead}>
                            <span className={styles.consensusPct}>
                              {consensusPct}% consensus
                            </span>
                            {isPicked && currentReveal.correct && (
                              <span className={`${styles.revealStatusBadge} ${styles.revealBadgeCorrect}`}>
                                ✓ Correct
                              </span>
                            )}
                            {isMissPick && (
                              <span className={`${styles.revealStatusBadge} ${styles.revealBadgeMiss}`}>
                                ✗ Miss
                              </span>
                            )}
                            {isHigher && !isPicked && (
                              <span className={`${styles.revealStatusBadge} ${styles.revealBadgeHigher}`}>
                                Higher Aura
                              </span>
                            )}
                          </div>
                          <div className={styles.consensusBarTrack} aria-hidden="true">
                            <div
                              className={`${styles.consensusBarFill} ${
                                isHigher
                                  ? styles.consensusBarFillWinner
                                  : isMissPick
                                    ? styles.consensusBarFillMiss
                                    : ''
                              }`}
                              style={{ width: `${consensusPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {idx === 0 && (
                    <div className={styles.versus} aria-hidden="true">
                      <div className={styles.versusLine} />
                      <div className={styles.versusPill}>VS</div>
                      <div className={styles.versusLine} />
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>

          {/* Bottom Bar: Pre-pick keyboard hints OR Post-pick result + advance */}
          {phase === 'picking' ? (
            <div className={styles.footerBar}>
              <div className={styles.keyHints}>
                <span className={styles.keyHintItem}>
                  <kbd>←</kbd> / <kbd>1</kbd> <span>pick left</span>
                </span>
                <span className={styles.keyHintItem}>
                  <kbd>→</kbd> / <kbd>2</kbd> <span>pick right</span>
                </span>
              </div>
              <span className={styles.bandHint}>
                Round {rounds.length + 1} · No votes recorded
              </span>
            </div>
          ) : currentReveal ? (
            <div
              className={`${styles.footerBar} ${
                currentReveal.correct ? styles.footerBarCorrect : styles.footerBarMiss
              }`}
              data-testid="quiz-reveal-banner"
            >
              <div className={styles.outcomeSummary}>
                <span
                  className={`${styles.outcomePill} ${
                    currentReveal.correct ? styles.outcomePillCorrect : styles.outcomePillMiss
                  }`}
                >
                  {currentReveal.correct ? '✓ Correct' : '✗ Miss'}
                </span>
                <span className={styles.outcomeText}>
                  <strong>
                    {currentReveal.winnerId === currentReveal.a.id
                      ? currentReveal.a.name
                      : currentReveal.b.name}
                  </strong>{' '}
                  leads by <strong>+{currentReveal.eloGap} Aura</strong>
                </span>
              </div>

              <button
                type="button"
                className={styles.advanceBtn}
                onClick={handleAdvance}
                data-testid="quiz-advance-btn"
              >
                <span>{currentReveal.correct ? 'Next round →' : 'See results →'}</span>
                <kbd>Space</kbd>
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
