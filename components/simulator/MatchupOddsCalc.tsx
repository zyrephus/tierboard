'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useShell } from '@/components/Shell';
import { Logo } from '@/components/Logo';
import { TierEmblem } from '@/components/TierEmblem';
import { INDEX_SCALE, isRanked, winProbability } from '@/lib/company';
import { impliedOdds } from '@/lib/simulator';
import { tierFor } from '@/lib/tier';
import type { CompanyState } from '@/lib/types';
import styles from './simulator.module.css';

interface MatchupOddsCalcProps {
  companyAId: string | null;
  companyBId: string | null;
  onSelectPair: (aId: string, bId: string) => void;
}

function upsetAssessment(probA: number, nameA: string, nameB: string) {
  const favProb = Math.max(probA, 1 - probA);
  const dogProb = 1 - favProb;
  const underdog = probA >= 0.5 ? nameB : nameA;

  if (favProb < 0.58) {
    return {
      label: 'Toss-Up',
      detail: `${(dogProb * 100).toFixed(1)}% underdog chance`,
      tone: 'low' as const,
    };
  }
  if (favProb < 0.72) {
    return {
      label: 'Moderate Edge',
      detail: `${underdog} upset at ${(dogProb * 100).toFixed(1)}%`,
      tone: 'med' as const,
    };
  }
  if (favProb < 0.88) {
    return {
      label: 'Upset Alert',
      detail: `${underdog} needs ${(dogProb * 100).toFixed(1)}% shot`,
      tone: 'high' as const,
    };
  }
  return {
    label: 'Heavy Upset Zone',
    detail: `${underdog} is ${(dogProb * 100).toFixed(1)}% longshot`,
    tone: 'high' as const,
  };
}

export function MatchupOddsCalc({
  companyAId,
  companyBId,
  onSelectPair,
}: MatchupOddsCalcProps) {
  const { state } = useShell();

  const sortedCompanies = useMemo(() => {
    const all = Object.values(state.companies);
    const ranked = all.filter(isRanked);
    const pool = ranked.length >= 2 ? ranked : all;
    return [...pool].sort((a, b) => b.elo - a.elo || a.name.localeCompare(b.name));
  }, [state.companies]);

  const rankById = useMemo(() => {
    const map = new Map<string, number>();
    sortedCompanies.forEach((c, idx) => map.set(c.id, idx + 1));
    return map;
  }, [sortedCompanies]);

  const resolvedPair = useMemo((): [CompanyState, CompanyState] | null => {
    if (sortedCompanies.length < 2) return null;
    const byId = new Map(sortedCompanies.map(c => [c.id, c]));

    const defaultA = byId.get('openai') ?? sortedCompanies[0];
    const defaultB =
      (byId.get('stripe')?.id !== defaultA.id ? byId.get('stripe') : undefined) ??
      sortedCompanies.find(c => c.id !== defaultA.id) ??
      sortedCompanies[1];

    const a = (companyAId && byId.get(companyAId)) || defaultA;
    let b = (companyBId && byId.get(companyBId)) || defaultB;
    if (b.id === a.id) {
      b = sortedCompanies.find(c => c.id !== a.id) ?? sortedCompanies[0];
    }
    return [a, b];
  }, [sortedCompanies, companyAId, companyBId]);

  const closestRivalry = useMemo((): [string, string] | null => {
    if (sortedCompanies.length < 2) return null;
    let bestDiff = Infinity;
    let pair: [string, string] = [sortedCompanies[0].id, sortedCompanies[1].id];
    for (let i = 0; i < sortedCompanies.length - 1; i++) {
      const diff = Math.abs(sortedCompanies[i].elo - sortedCompanies[i + 1].elo);
      if (diff < bestDiff) {
        bestDiff = diff;
        pair = [sortedCompanies[i].id, sortedCompanies[i + 1].id];
      }
    }
    return pair;
  }, [sortedCompanies]);

  return (
    <section id="matchup-odds" className={styles.section} aria-labelledby="sec-04-title">
      <div className={styles.sectionHeader}>
        <div className={styles.sectionHeadingGroup}>
          <div className={styles.sectionNum}>04</div>
          <h2 id="sec-04-title" className={styles.sectionTitle}>
            Live Matchup Odds Calculator
          </h2>
          <p className={styles.sectionDesc}>
            Pick any two live companies from the current TierBoard index to inspect their
            Bradley-Terry win probability, implied odds ratio, and upset threshold.
          </p>
        </div>
        <span className={styles.formulaPill}>
          P(A &gt; B) = 1 / (1 + 10^(−ΔAura / {INDEX_SCALE}))
        </span>
      </div>

      <div className={`${styles.panel} ${styles.panelStack}`}>
        {!state.loaded || !resolvedPair ? (
          <div className={styles.loadingBox}>Loading live TierBoard companies…</div>
        ) : (
          (() => {
            const [companyA, companyB] = resolvedPair;
            const deltaAura = companyA.elo - companyB.elo;
            const probA = winProbability(companyA.elo, companyB.elo);
            const pctA = Math.round(probA * 1000) / 10;
            const pctB = Math.round((100 - pctA) * 10) / 10;
            const odds = impliedOdds(probA);
            const upset = upsetAssessment(probA, companyA.name, companyB.name);
            const rankA = rankById.get(companyA.id) ?? 1;
            const rankB = rankById.get(companyB.id) ?? 2;

            const topTwoPair: [string, string] = [
              sortedCompanies[0].id,
              sortedCompanies[1].id,
            ];
            const topVsFifthPair: [string, string] | null =
              sortedCompanies.length >= 5
                ? [sortedCompanies[0].id, sortedCompanies[4].id]
                : null;

            return (
              <>
                {/* Quick live matchup chips */}
                <div className={styles.pillGroup} role="group" aria-label="Quick live matchups">
                  <button
                    type="button"
                    className={styles.pill}
                    onClick={() => onSelectPair(topTwoPair[0], topTwoPair[1])}
                  >
                    #1 vs #2 ({sortedCompanies[0].name} vs {sortedCompanies[1].name})
                  </button>
                  {topVsFifthPair && (
                    <button
                      type="button"
                      className={styles.pill}
                      onClick={() => onSelectPair(topVsFifthPair[0], topVsFifthPair[1])}
                    >
                      #1 vs #5 ({sortedCompanies[0].name} vs {sortedCompanies[4].name})
                    </button>
                  )}
                  {closestRivalry && (
                    <button
                      type="button"
                      className={styles.pill}
                      onClick={() => onSelectPair(closestRivalry[0], closestRivalry[1])}
                    >
                      Closest Rivalry
                    </button>
                  )}
                </div>

                {/* Company A / B Pickers */}
                <div className={styles.oddsPickerRow}>
                  <div className={styles.pickerField}>
                    <label htmlFor="odds-select-a" className={styles.pickerLabel}>
                      Company A
                    </label>
                    <select
                      id="odds-select-a"
                      data-testid="odds-select-a"
                      className={styles.selectInput}
                      value={companyA.id}
                      onChange={e => onSelectPair(e.target.value, companyB.id)}
                    >
                      {sortedCompanies.map(c => (
                        <option key={c.id} value={c.id} disabled={c.id === companyB.id}>
                          #{rankById.get(c.id)} {c.name} ({Math.round(c.elo)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    className={styles.swapBtn}
                    onClick={() => onSelectPair(companyB.id, companyA.id)}
                    aria-label="Swap Company A and Company B"
                  >
                    ⇄ Swap
                  </button>

                  <div className={styles.pickerField}>
                    <label htmlFor="odds-select-b" className={styles.pickerLabel}>
                      Company B
                    </label>
                    <select
                      id="odds-select-b"
                      data-testid="odds-select-b"
                      className={styles.selectInput}
                      value={companyB.id}
                      onChange={e => onSelectPair(companyA.id, e.target.value)}
                    >
                      {sortedCompanies.map(c => (
                        <option key={c.id} value={c.id} disabled={c.id === companyA.id}>
                          #{rankById.get(c.id)} {c.name} ({Math.round(c.elo)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Selected Company Summaries */}
                <div className={styles.matchupCards}>
                  {[
                    { company: companyA, rank: rankA, side: 'A' },
                    { company: companyB, rank: rankB, side: 'B' },
                  ].map(({ company, rank, side }) => (
                    <div key={`${side}-${company.id}`} className={styles.companySummary}>
                      <div className={styles.companyLeft}>
                        <Logo company={company} size={34} />
                        <div className={styles.companyMeta}>
                          <Link
                            href={`/company/${company.id}`}
                            className={styles.companyNameLink}
                          >
                            {company.name}
                          </Link>
                          <span className={styles.companySub}>
                            #{rank} · {company.votes.toLocaleString()} votes
                          </span>
                        </div>
                      </div>
                      <div className={styles.companyRight}>
                        <TierEmblem tier={tierFor(rank)} size={22} />
                        <span className={styles.companyAura}>{Math.round(company.elo)}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Probability Split Bar */}
                <div className={styles.probBarWrap}>
                  <div className={styles.probBarLabels}>
                    <span className={styles.probSideA}>
                      <span
                        className={`${styles.probPct} ${styles.probPctA}`}
                        data-testid="odds-pct-a"
                      >
                        {pctA.toFixed(1)}%
                      </span>
                      <span className={styles.probName}>{companyA.name}</span>
                    </span>
                    <span className={styles.probSideB}>
                      <span className={styles.probName}>{companyB.name}</span>
                      <span
                        className={`${styles.probPct} ${styles.probPctB}`}
                        data-testid="odds-pct-b"
                      >
                        {pctB.toFixed(1)}%
                      </span>
                    </span>
                  </div>

                  <div
                    className={styles.probBarTrack}
                    role="img"
                    aria-label={`${companyA.name} ${pctA.toFixed(1)}% vs ${companyB.name} ${pctB.toFixed(1)}%`}
                  >
                    <div
                      className={styles.probBarFillA}
                      style={{ width: `${pctA}%` }}
                    />
                    <div
                      className={styles.probBarFillB}
                      style={{ width: `${pctB}%` }}
                    />
                  </div>
                </div>

                {/* 4 Telemetry Metrics */}
                <div className={styles.oddsMetrics}>
                  <div className={styles.statCard}>
                    <div className={styles.statValue} data-testid="odds-delta-aura">
                      {deltaAura >= 0 ? `+${Math.round(deltaAura)}` : Math.round(deltaAura)}
                    </div>
                    <div className={styles.statLabel}>ΔAura (A − B)</div>
                  </div>
                  <div className={styles.statCard}>
                    <div className={styles.statValue} data-testid="odds-ratio">
                      {odds}
                    </div>
                    <div className={styles.statLabel}>Implied Odds (A : B)</div>
                  </div>
                  <div className={styles.statCard}>
                    <div className={styles.statValue}>
                      {(Math.pow(10, deltaAura / INDEX_SCALE)).toFixed(2)}×
                    </div>
                    <div className={styles.statLabel}>Strength Ratio pA/pB</div>
                  </div>
                  <div className={styles.statCard}>
                    <div
                      className={`${styles.statValue} ${
                        upset.tone === 'high'
                          ? styles.upsetBadgeHigh
                          : upset.tone === 'med'
                            ? styles.upsetBadgeMed
                            : styles.upsetBadgeLow
                      }`}
                      style={{ fontSize: 15 }}
                      data-testid="odds-upset-label"
                    >
                      {upset.label}
                    </div>
                    <div className={styles.statLabel}>{upset.detail}</div>
                  </div>
                </div>
              </>
            );
          })()
        )}
      </div>
    </section>
  );
}
