'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useShell } from '@/components/Shell';
import { CollectibleCompanyCard } from '@/components/CollectibleCompanyCard';
import { TierEmblem } from '@/components/TierEmblem';
import { isRanked, winProbability } from '@/lib/company';
import { tierFor } from '@/lib/tier';
import {
  dailyNumber,
  defaultDailyState,
  formatCountdown,
  formatDailyShareText,
  loadDailyState,
  msUntilNextUtcMidnight,
  pickDailyRivalry,
  saveDailyState,
  updateDailyStreak,
  utcDayKey,
  type DailyState,
} from '@/lib/daily';
import type { CompanyState } from '@/lib/types';
import styles from './daily.module.css';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function CardRevealStrip({
  company,
  isPicked,
}: {
  company: CompanyState;
  isPicked: boolean;
}) {
  const ranked = isRanked(company) && company.rank != null;
  const tier = ranked && company.rank != null ? tierFor(company.rank) : null;

  return (
    <div
      className={`${styles.cardReveal} ${isPicked ? styles.cardRevealPicked : ''}`}
      data-testid={`daily-reveal-${company.id}`}
    >
      <div className={styles.revealLeft}>
        {tier && <TierEmblem tier={tier} size={28} />}
        <div className={styles.revealRankGroup}>
          <span className={styles.revealRank}>
            {ranked && company.rank != null ? `#${company.rank}` : 'Unranked'}
          </span>
          <span className={isPicked ? styles.revealPickTag : styles.revealOtherTag}>
            {isPicked ? 'Your pick' : 'Opponent'}
          </span>
        </div>
      </div>

      <div className={styles.revealAura}>
        <span className={styles.revealAuraVal}>
          {Math.round(company.elo).toLocaleString()}
        </span>
        <span className={styles.revealAuraLabel}>Aura</span>
      </div>
    </div>
  );
}

export function DailyScreen() {
  const { state, vote } = useShell();

  const [clock, setClock] = useState<{
    dayKey: string;
    num: number;
    countdown: string;
  } | null>(null);
  const [dailyState, setDailyState] = useState<DailyState>(defaultDailyState);
  const [hydrated, setHydrated] = useState(false);
  const [copied, setCopied] = useState(false);

  // Hydrate UTC clock & localStorage daily state on mount, then tick every second.
  useEffect(() => {
    const syncClock = () => {
      const now = new Date();
      setClock({
        dayKey: utcDayKey(now),
        num: dailyNumber(now),
        countdown: formatCountdown(msUntilNextUtcMidnight(now)),
      });
    };

    setDailyState(loadDailyState());
    syncClock();
    setHydrated(true);

    const id = window.setInterval(syncClock, 1000);
    return () => window.clearInterval(id);
  }, []);

  const dayKey = clock?.dayKey ?? '';
  const num = clock?.num ?? 1;
  const countdown = clock?.countdown ?? '--:--:--';

  const pair = useMemo(() => {
    if (!state.loaded || !dayKey) return null;
    return pickDailyRivalry(state.companies, dayKey);
  }, [state.loaded, state.companies, dayKey]);

  const answeredPickId = dayKey ? dailyState.answeredDays[dayKey] ?? null : null;
  const hasVoted =
    hydrated &&
    pair !== null &&
    answeredPickId !== null &&
    (answeredPickId === pair[0].id || answeredPickId === pair[1].id);

  const handlePick = useCallback(
    (winnerId: string) => {
      if (!pair || !dayKey || hasVoted) return;
      const loserId = pair[0].id === winnerId ? pair[1].id : pair[0].id;
      vote(winnerId, loserId, 'random');
      setDailyState(prev => {
        const next = updateDailyStreak(prev, dayKey, winnerId);
        saveDailyState(next);
        return next;
      });
    },
    [pair, dayKey, hasVoted, vote],
  );

  // Keyboard shortcuts in pre-vote state (ArrowLeft / 1 -> left, ArrowRight / 2 -> right)
  useEffect(() => {
    if (!pair || hasVoted) return;
    function onKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft' || e.key === '1') {
        e.preventDefault();
        handlePick(pair![0].id);
      } else if (e.key === 'ArrowRight' || e.key === '2') {
        e.preventDefault();
        handlePick(pair![1].id);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pair, hasVoted, handlePick]);

  const pickedCompany = hasVoted && pair
    ? (pair[0].id === answeredPickId ? pair[0] : pair[1])
    : null;
  const otherCompany = hasVoted && pair
    ? (pair[0].id === answeredPickId ? pair[1] : pair[0])
    : null;

  const modelPct =
    pickedCompany && otherCompany
      ? Math.round(winProbability(pickedCompany.elo, otherCompany.elo) * 100)
      : null;

  const handleCopy = useCallback(async () => {
    if (!pickedCompany || !otherCompany || modelPct === null) return;
    const text = formatDailyShareText({
      num,
      picked: pickedCompany,
      other: otherCompany,
      modelPct,
      streak: dailyState.streak,
    });
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
    } catch {
      // Clipboard write may be denied in restricted environments; still show transient confirmation
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }, [num, pickedCompany, otherCompany, modelPct, dailyState.streak]);

  const showSkeleton = !state.loaded || !hydrated;

  return (
    <section className={styles.screen} aria-label="Daily Rivalry">
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.eyebrowRow}>
            <span className={styles.eyebrow} data-testid="daily-eyebrow">
              <span className={styles.eyebrowDot} aria-hidden="true" />
              DAILY RIVALRY · #{num}
            </span>
            {hydrated && dailyState.streak > 0 && (
              <span className={styles.streakBadge} data-testid="daily-header-streak">
                {dailyState.streak}-day streak
              </span>
            )}
          </div>
          <h1 className={styles.prompt}>
            {hasVoted ? "Today's verdict is in" : 'Would you rather work at'}
          </h1>
        </div>

        <div className={styles.headerRight} aria-live="off">
          <span className={styles.countdownValue} data-testid="daily-countdown">
            {countdown}
          </span>
          <span className={styles.countdownLabel}>Resets 00:00 UTC</span>
        </div>
      </header>

      {showSkeleton ? (
        <div className={styles.matchup} aria-hidden="true">
          <div className={styles.slot}>
            <div className={styles.skeletonCard} />
          </div>
          <div className={styles.versus}>
            <div className={styles.versusLine} />
            <div className={styles.versusText}>VS</div>
            <div className={styles.versusLine} />
          </div>
          <div className={styles.slot}>
            <div className={styles.skeletonCard} />
          </div>
        </div>
      ) : !pair ? (
        <div className={styles.emptyState}>
          Not enough companies loaded to generate today&apos;s rivalry.
        </div>
      ) : (
        <>
          <div className={styles.matchup} data-testid="daily-matchup">
            <div className={styles.slot}>
              <CollectibleCompanyCard
                company={pair[0]}
                variant="vote"
                showTier={hasVoted}
                side="left"
                onSelect={hasVoted ? undefined : () => handlePick(pair[0].id)}
                picked={hasVoted && answeredPickId === pair[0].id}
                dimmed={hasVoted && answeredPickId !== pair[0].id}
                ariaLabel={
                  hasVoted
                    ? `${pair[0].name} daily matchup card`
                    : `Vote for ${pair[0].name} in Daily Rivalry`
                }
              />
              {hasVoted && (
                <CardRevealStrip
                  company={pair[0]}
                  isPicked={answeredPickId === pair[0].id}
                />
              )}
            </div>

            <div className={styles.versus}>
              <div className={styles.versusLine} />
              <div className={styles.versusText}>VS</div>
              <div className={styles.versusLine} />
            </div>

            <div className={styles.slot}>
              <CollectibleCompanyCard
                company={pair[1]}
                variant="vote"
                showTier={hasVoted}
                side="right"
                onSelect={hasVoted ? undefined : () => handlePick(pair[1].id)}
                picked={hasVoted && answeredPickId === pair[1].id}
                dimmed={hasVoted && answeredPickId !== pair[1].id}
                ariaLabel={
                  hasVoted
                    ? `${pair[1].name} daily matchup card`
                    : `Vote for ${pair[1].name} in Daily Rivalry`
                }
              />
              {hasVoted && (
                <CardRevealStrip
                  company={pair[1]}
                  isPicked={answeredPickId === pair[1].id}
                />
              )}
            </div>
          </div>

          {!hasVoted ? (
            <div className={styles.preVoteFooter}>
              <span className={styles.keyHint}>
                <kbd>←</kbd> / <kbd>1</kbd>
                <span>pick left</span>
              </span>
              <span className={styles.keyHint}>
                <kbd>→</kbd> / <kbd>2</kbd>
                <span>pick right</span>
              </span>
            </div>
          ) : (
            pickedCompany &&
            otherCompany &&
            modelPct !== null && (
              <div className={styles.verdictPanel} data-testid="daily-verdict">
                <div className={styles.agreementHeader}>
                  <div className={styles.agreementTitle}>
                    <span
                      className={styles.agreementCallout}
                      data-testid="daily-model-agreement"
                    >
                      {modelPct >= 50
                        ? `${modelPct}% model favorite`
                        : `${modelPct}% hot take`}
                    </span>
                    <span
                      className={
                        modelPct >= 50
                          ? styles.agreementBadgeFavorite
                          : styles.agreementBadgeHotTake
                      }
                    >
                      {modelPct >= 50 ? 'Consensus' : 'Contrarian'}
                    </span>
                  </div>
                  <span className={styles.agreementSub}>
                    Bradley-Terry win probability
                  </span>
                </div>

                <div
                  className={styles.barTrack}
                  role="img"
                  aria-label={`${pickedCompany.name} ${modelPct}% vs ${otherCompany.name} ${100 - modelPct}%`}
                >
                  <div
                    className={styles.barPicked}
                    style={{ width: `${Math.max(4, Math.min(96, modelPct))}%` }}
                  />
                  <div
                    className={styles.barOther}
                    style={{ width: `${Math.max(4, Math.min(96, 100 - modelPct))}%` }}
                  />
                </div>

                <div className={styles.barLegend}>
                  <span className={styles.barLegendPicked}>
                    {pickedCompany.name} · {modelPct}%
                  </span>
                  <span>
                    {otherCompany.name} · {100 - modelPct}%
                  </span>
                </div>

                <div className={styles.actions}>
                  <div className={styles.actionGroup}>
                    <span className={styles.streakChip} data-testid="daily-verdict-streak">
                      {dailyState.streak}-day streak
                    </span>
                    <button
                      type="button"
                      className={`${styles.copyBtn} ${copied ? styles.copyBtnCopied : ''}`}
                      onClick={handleCopy}
                      data-testid="daily-copy-btn"
                    >
                      {copied ? 'Copied' : 'Copy result'}
                    </button>
                  </div>

                  <div className={styles.actionGroup}>
                    <Link
                      href={`/compare/${pair[0].id}-vs-${pair[1].id}`}
                      className={styles.navLink}
                    >
                      Full breakdown →
                    </Link>
                    <Link href="/" className={`${styles.navLink} ${styles.navLinkPrimary}`}>
                      Keep voting →
                    </Link>
                  </div>
                </div>
              </div>
            )
          )}
        </>
      )}
    </section>
  );
}
