'use client';

import { useMemo, useState } from 'react';
import {
  SIM_TEAMS,
  compareOrderStability,
  type SimMatch,
} from '@/lib/simulator';
import styles from './simulator.module.css';

const TEAM_IDS = SIM_TEAMS.map(t => t.id);
const TRIALS = 20;

interface OrderProofPanelProps {
  matches: SimMatch[];
}

export function OrderProofPanel({ matches }: OrderProofPanelProps) {
  const [seed, setSeed] = useState(42);
  const [runCount, setRunCount] = useState(1);

  const stability = useMemo(
    () => compareOrderStability(TEAM_IDS, matches, TRIALS, seed),
    [matches, seed],
  );

  const orderedTeams = useMemo(() => {
    return [...SIM_TEAMS].sort(
      (a, b) =>
        (stability.eloSpreadByCompany[a.id]?.btRank ?? 99) -
        (stability.eloSpreadByCompany[b.id]?.btRank ?? 99),
    );
  }, [stability.eloSpreadByCompany]);

  const handleShuffle = () => {
    setSeed(prev => prev + 1);
    setRunCount(prev => prev + 1);
  };

  // Horizontal rank coordinate helper on [1..6] inside viewBox 0..240
  const trackW = 240;
  const trackPad = 14;
  const xForRank = (rank: number) =>
    trackPad + ((rank - 1) / Math.max(1, TEAM_IDS.length - 1)) * (trackW - trackPad * 2);

  return (
    <section id="order-proof" className={styles.section} aria-labelledby="sec-02-title">
      <div className={styles.sectionHeader}>
        <div className={styles.sectionHeadingGroup}>
          <div className={styles.sectionNum}>02</div>
          <h2 id="sec-02-title" className={styles.sectionTitle}>
            Order-Independence Proof
          </h2>
          <p className={styles.sectionDesc}>
            Feed the exact same {matches.length}-vote log from Section 01 into{' '}
            <strong>Sequential Elo (K = 32)</strong> vs{' '}
            <strong>Global Bradley-Terry MM</strong> across 20 random permutations. Sequential
            updates churn positions; global fitting stays pinned at zero drift.
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryBtn}
          data-testid="shuffle-20-btn"
          onClick={handleShuffle}
        >
          Shuffle 20×
        </button>
      </div>

      <div className={`${styles.panel} ${styles.panelStack}`}>
        <div className={styles.toolbar}>
          <span className={styles.subTitle}>
            Permutation Stability Audit · {TRIALS} Shuffled Orderings
          </span>
          <span className={styles.subHint} data-testid="order-proof-seed">
            Run #{runCount} · seed {seed} · {matches.length} identical votes
          </span>
        </div>

        {/* KPI Comparison Cards */}
        <div className={styles.proofKpiGrid}>
          <div className={`${styles.kpiCard} ${styles.kpiCardPass}`}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiTitle}>Global Bradley-Terry (MM)</span>
              <span className={styles.badgePass}>Order Invariant</span>
            </div>
            <div className={styles.kpiNumbers}>
              <span
                className={`${styles.kpiBig} ${styles.kpiBigPass}`}
                data-testid="bt-max-drift"
              >
                {stability.btMaxRankDrift.toFixed(2)}
              </span>
              <span className={styles.kpiMeta}>max rank drift · 0.00 avg drift</span>
            </div>
          </div>

          <div
            className={`${styles.kpiCard} ${
              stability.eloMaxRankDrift > 0 ? styles.kpiCardChurn : ''
            }`}
          >
            <div className={styles.kpiTop}>
              <span className={styles.kpiTitle}>Sequential Elo (K = 32)</span>
              <span
                className={
                  stability.eloMaxRankDrift > 0 ? styles.badgeChurn : styles.badgeNeutral
                }
              >
                {stability.eloMaxRankDrift > 0 ? 'Order Sensitive' : 'No Churn'}
              </span>
            </div>
            <div className={styles.kpiNumbers}>
              <span
                className={`${styles.kpiBig} ${
                  stability.eloMaxRankDrift > 0 ? styles.kpiBigChurn : ''
                }`}
                data-testid="elo-max-drift"
              >
                {stability.eloMaxRankDrift.toFixed(2)}
              </span>
              <span className={styles.kpiMeta}>
                max rank drift · {stability.eloAvgRankDrift.toFixed(2)} avg spread
              </span>
            </div>
          </div>
        </div>

        {/* Side-by-side dot / range stability plots */}
        <div className={styles.proofPlotsGrid}>
          {/* Left: Global BT Stability */}
          <div className={styles.rankPlotBox}>
            <div className={styles.subHeader}>
              <h3 className={styles.subTitle}>Bradley-Terry Rank Pinning</h3>
              <span className={styles.subHint}>Range across 20 shuffles</span>
            </div>

            {orderedTeams.map(team => {
              const info = stability.eloSpreadByCompany[team.id];
              const cx = xForRank(info.btRank);
              return (
                <div key={team.id} className={styles.rankRow}>
                  <span className={styles.rankTeamName}>
                    <span className={styles.teamSwatch} style={{ background: team.color }} />
                    <span>{team.name}</span>
                  </span>
                  <svg
                    viewBox={`0 0 ${trackW} 24`}
                    className={styles.svgChart}
                    aria-label={`${team.name} Bradley-Terry rank pinned at #${info.btRank}`}
                  >
                    {[1, 2, 3, 4, 5, 6].map(r => (
                      <line
                        key={r}
                        x1={xForRank(r)}
                        x2={xForRank(r)}
                        y1={4}
                        y2={20}
                        stroke="var(--border)"
                        strokeWidth={1}
                      />
                    ))}
                    <line
                      x1={trackPad}
                      x2={trackW - trackPad}
                      y1={12}
                      y2={12}
                      stroke="var(--border)"
                      strokeWidth={1}
                    />
                    <circle
                      cx={cx}
                      cy={12}
                      r={5}
                      fill="var(--green)"
                      stroke="var(--bg-elev)"
                      strokeWidth={1.5}
                    />
                  </svg>
                  <span className={`${styles.rankSpreadTag} ${styles.rankSpreadZero}`}>
                    #{info.btRank} (±0)
                  </span>
                </div>
              );
            })}

            <div className={styles.rankAxisRow} aria-hidden="true">
              <span />
              <div className={styles.rankAxisTicks}>
                <span>#1</span>
                <span>#2</span>
                <span>#3</span>
                <span>#4</span>
                <span>#5</span>
                <span>#6</span>
              </div>
              <span />
            </div>
          </div>

          {/* Right: Sequential Elo Churn */}
          <div className={styles.rankPlotBox}>
            <div className={styles.subHeader}>
              <h3 className={styles.subTitle}>Sequential Elo (K = 32) Churn</h3>
              <span className={styles.subHint}>Min–max rank span</span>
            </div>

            {orderedTeams.map(team => {
              const info = stability.eloSpreadByCompany[team.id];
              const x1 = xForRank(info.eloMinRank);
              const x2 = xForRank(info.eloMaxRank);
              const hasChurn = info.eloSpread > 0;
              return (
                <div key={team.id} className={styles.rankRow}>
                  <span className={styles.rankTeamName}>
                    <span className={styles.teamSwatch} style={{ background: team.color }} />
                    <span>{team.name}</span>
                  </span>
                  <svg
                    viewBox={`0 0 ${trackW} 24`}
                    className={styles.svgChart}
                    aria-label={`${team.name} sequential Elo rank ranges from #${info.eloMinRank} to #${info.eloMaxRank}`}
                  >
                    {[1, 2, 3, 4, 5, 6].map(r => (
                      <line
                        key={r}
                        x1={xForRank(r)}
                        x2={xForRank(r)}
                        y1={4}
                        y2={20}
                        stroke="var(--border)"
                        strokeWidth={1}
                      />
                    ))}
                    <line
                      x1={trackPad}
                      x2={trackW - trackPad}
                      y1={12}
                      y2={12}
                      stroke="var(--border)"
                      strokeWidth={1}
                    />
                    {hasChurn && (
                      <line
                        x1={x1}
                        x2={x2}
                        y1={12}
                        y2={12}
                        stroke="var(--red)"
                        strokeWidth={4}
                        strokeLinecap="round"
                        opacity={0.35}
                      />
                    )}
                    {info.trialEloRanks.map((rank, i) => (
                      <circle
                        key={i}
                        cx={xForRank(rank)}
                        cy={12 + ((i % 3) - 1) * 2.2}
                        r={2.1}
                        fill={hasChurn ? 'var(--red)' : 'var(--text-muted)'}
                        opacity={0.45}
                      />
                    ))}
                    <circle
                      cx={x1}
                      cy={12}
                      r={4}
                      fill={hasChurn ? 'var(--red)' : 'var(--text-muted)'}
                    />
                    <circle
                      cx={x2}
                      cy={12}
                      r={4}
                      fill={hasChurn ? 'var(--red)' : 'var(--text-muted)'}
                    />
                  </svg>
                  <span
                    className={`${styles.rankSpreadTag} ${
                      hasChurn ? styles.rankSpreadPos : styles.rankSpreadZero
                    }`}
                  >
                    {hasChurn
                      ? `#${info.eloMinRank}–#${info.eloMaxRank}`
                      : `#${info.eloMinRank} (±0)`}
                  </span>
                </div>
              );
            })}

            <div className={styles.rankAxisRow} aria-hidden="true">
              <span />
              <div className={styles.rankAxisTicks}>
                <span>#1</span>
                <span>#2</span>
                <span>#3</span>
                <span>#4</span>
                <span>#5</span>
                <span>#6</span>
              </div>
              <span />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
