'use client';

import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useShell } from '@/components/Shell';
import { useSectors } from '@/lib/sectors-context';
import { winProbability } from '@/lib/company';
import { buildPulseDigest, formatPulseBrief } from '@/lib/pulse';
import type { PulseCompany } from '@/lib/pulse';
import { Logo } from '@/components/Logo';
import { TierEmblem } from '@/components/TierEmblem';
import { TrendArrow } from '@/components/leaderboard/TrendArrow';
import styles from './pulse.module.css';

function formatAura(elo: number): string {
  return Math.round(elo).toLocaleString('en-US');
}

function formatSectorDelta(delta: number): string {
  return `${delta > 0 ? '+' : ''}${delta.toFixed(1)}`;
}

function MoverRow({ company }: { company: PulseCompany }) {
  const subMeta = [company.stage, company.hqCity].filter(Boolean).join(' · ');
  return (
    <Link href={`/company/${company.id}`} className={styles.moverRow}>
      <div className={styles.moverLeft}>
        <span className={styles.moverRank}>#{company.rank}</span>
        <TierEmblem tier={company.tier} size={20} />
        <Logo company={company} size={28} />
        <div className={styles.moverInfo}>
          <span className={styles.moverName}>{company.name}</span>
          {subMeta && <span className={styles.moverMeta}>{subMeta}</span>}
        </div>
      </div>
      <div className={styles.moverRight}>
        <span className={styles.moverAura}>{formatAura(company.elo)}</span>
        <span className={styles.moverTrendWrap}>
          <TrendArrow value={company.delta24h} />
        </span>
      </div>
    </Link>
  );
}

function PulseSkeleton() {
  return (
    <div className={styles.pulse} aria-busy="true" aria-label="Loading Prestige Pulse">
      <div className={styles.masthead}>
        <div className={styles.mastheadLeft}>
          <div className={styles.skeletonBar} style={{ width: 130, height: 18 }} />
          <div className={styles.skeletonBar} style={{ width: 260, height: 28 }} />
        </div>
        <div className={styles.skeletonBar} style={{ width: 220, height: 38 }} />
      </div>
      <div className={styles.skeletonCard}>
        <div className={styles.skeletonBar} style={{ width: '35%', height: 12 }} />
        <div className={styles.skeletonBar} style={{ width: '92%', height: 18 }} />
        <div className={styles.skeletonBar} style={{ width: '74%', height: 18 }} />
      </div>
      <div className={styles.moversGrid}>
        <div className={styles.skeletonCard}>
          <div className={styles.skeletonBar} style={{ width: '40%', height: 14 }} />
          <div className={styles.skeletonBar} style={{ width: '100%', height: 36 }} />
          <div className={styles.skeletonBar} style={{ width: '100%', height: 36 }} />
          <div className={styles.skeletonBar} style={{ width: '100%', height: 36 }} />
        </div>
        <div className={styles.skeletonCard}>
          <div className={styles.skeletonBar} style={{ width: '40%', height: 14 }} />
          <div className={styles.skeletonBar} style={{ width: '100%', height: 36 }} />
          <div className={styles.skeletonBar} style={{ width: '100%', height: 36 }} />
          <div className={styles.skeletonBar} style={{ width: '100%', height: 36 }} />
        </div>
      </div>
    </div>
  );
}

export function PulseScreen() {
  const { state } = useShell();
  const sectors = useSectors();
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const digest = useMemo(
    () =>
      buildPulseDigest(state.companies, sectors, {
        totalVotes: state.totalVotes,
        winProbabilityFn: winProbability,
      }),
    [state.companies, state.totalVotes, sectors],
  );

  const handleCopyDigest = useCallback(async () => {
    const text = formatPulseBrief(digest);
    let copiedOk = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copiedOk = true;
      }
    } catch {
      copiedOk = false;
    }

    if (!copiedOk) {
      // Fallback for restricted clipboard environments
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        copiedOk = document.execCommand('copy');
      } catch {
        copiedOk = false;
      }
      document.body.removeChild(area);
    }

    if (copiedOk) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 2200);
    }
  }, [digest]);

  if (!state.loaded) {
    return <PulseSkeleton />;
  }

  return (
    <div className={styles.pulse}>
      {/* Editorial Bloomberg-Wire Masthead */}
      <header className={styles.masthead}>
        <div className={styles.mastheadLeft}>
          <div className={styles.kickerRow}>
            <span className={styles.liveBadge}>
              <span className={styles.liveDot} aria-hidden="true" />
              PRESTIGE PULSE
            </span>
            <span className={styles.wireTag}>LIVE INDEX WIRE · 24H</span>
          </div>
          <h1 className={styles.title}>Market Movers Digest</h1>
          <p className={styles.subtitle}>
            Deterministic prestige swings, tightest rank battles, and community splits.
          </p>
        </div>

        <div className={styles.mastheadRight}>
          <div className={styles.mastheadStats} aria-label="Index summary">
            <div className={styles.statItem}>
              <span className={styles.statVal} data-testid="pulse-indexed-count">
                {digest.indexedCount.toLocaleString('en-US')}
              </span>
              <span className={styles.statLabel}>Indexed</span>
            </div>
            <span className={styles.statDivider} aria-hidden="true" />
            <div className={styles.statItem}>
              <span className={styles.statVal} data-testid="pulse-total-votes">
                {digest.totalVotes.toLocaleString('en-US')}
              </span>
              <span className={styles.statLabel}>Votes</span>
            </div>
          </div>

          <button
            type="button"
            className={`${styles.copyBtn} ${copied ? styles.copyBtnCopied : ''}`}
            onClick={handleCopyDigest}
            aria-live="polite"
          >
            {copied ? 'Copied' : 'Copy digest'}
          </button>
        </div>
      </header>

      {/* Lead Deterministic Wire Headline Card */}
      <section className={styles.wireCard} aria-label="Wire headline">
        <div className={styles.wireCardHead}>
          <span className={styles.wireCardKicker}>WIRE BRIEF</span>
          <span className={styles.wireCardStamp}>BRADLEY-TERRY 24H SNAPSHOT</span>
        </div>
        <p className={styles.wireHeadline} data-testid="pulse-headline">
          {digest.headline}
        </p>
      </section>

      {/* Compact Sector Heat Ticker Strip */}
      <section className={styles.tickerBar} aria-label="Sector Heat">
        <span className={styles.tickerLabel}>Sector Heat</span>
        <div className={styles.tickerGroups}>
          {digest.sectorHeat.surging.length > 0 && (
            <div className={styles.tickerGroup}>
              <span className={styles.tickerGroupTag}>Surging</span>
              {digest.sectorHeat.surging.map(s => (
                <span
                  key={s.sectorId}
                  className={`${styles.tickerChip} ${styles.tickerChipUp}`}
                  title={`Led by ${s.leaderName} (${s.companyCount} companies)`}
                >
                  <span>▲ {s.label}</span>
                  <span>{formatSectorDelta(s.avgDelta24h)}</span>
                </span>
              ))}
            </div>
          )}

          {digest.sectorHeat.surging.length > 0 && digest.sectorHeat.cooling.length > 0 && (
            <span className={styles.tickerSep} aria-hidden="true" />
          )}

          {digest.sectorHeat.cooling.length > 0 && (
            <div className={styles.tickerGroup}>
              <span className={styles.tickerGroupTag}>Cooling</span>
              {digest.sectorHeat.cooling.map(s => (
                <span
                  key={s.sectorId}
                  className={`${styles.tickerChip} ${styles.tickerChipDown}`}
                  title={`${s.companyCount} ranked companies`}
                >
                  <span>▼ {s.label}</span>
                  <span>{formatSectorDelta(s.avgDelta24h)}</span>
                </span>
              ))}
            </div>
          )}

          {digest.sectorHeat.surging.length === 0 && digest.sectorHeat.cooling.length === 0 && (
            <span className={styles.tickerEmpty}>All sectors trading flat over the last 24h</span>
          )}
        </div>
      </section>

      {/* 2-Column Movers Strip */}
      <section className={styles.moversGrid} aria-label="24h Market Movers">
        <div className={styles.panel} data-testid="pulse-risers">
          <div className={styles.panelHead}>
            <h2 className={`${styles.panelTitle} ${styles.panelTitleUp}`}>
              <span aria-hidden="true">▲</span> Top Risers (24h)
            </h2>
            <span className={styles.panelMeta}>
              {digest.topRisers.length} mover{digest.topRisers.length === 1 ? '' : 's'}
            </span>
          </div>
          {digest.topRisers.length > 0 ? (
            <div className={styles.moverList}>
              {digest.topRisers.map(company => (
                <MoverRow key={company.id} company={company} />
              ))}
            </div>
          ) : (
            <div className={styles.emptyPanel}>No companies gained more than 0.5 Aura in 24h.</div>
          )}
        </div>

        <div className={styles.panel} data-testid="pulse-fallers">
          <div className={styles.panelHead}>
            <h2 className={`${styles.panelTitle} ${styles.panelTitleDown}`}>
              <span aria-hidden="true">▼</span> Top Fallers (24h)
            </h2>
            <span className={styles.panelMeta}>
              {digest.topFallers.length} mover{digest.topFallers.length === 1 ? '' : 's'}
            </span>
          </div>
          {digest.topFallers.length > 0 ? (
            <div className={styles.moverList}>
              {digest.topFallers.map(company => (
                <MoverRow key={company.id} company={company} />
              ))}
            </div>
          ) : (
            <div className={styles.emptyPanel}>No companies dropped more than 0.5 Aura in 24h.</div>
          )}
        </div>
      </section>

      {/* Neck-and-Neck Battles Grid */}
      <section className={styles.sectionBlock} aria-label="Neck-and-Neck Battles" data-testid="pulse-battles">
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>Neck-and-Neck Battles</h2>
          <span className={styles.sectionSub}>Adjacent ranks separated by ≤ 15 Aura</span>
        </div>

        {digest.neckAndNeckBattles.length > 0 ? (
          <div className={styles.battlesGrid}>
            {digest.neckAndNeckBattles.map(battle => {
              const hiPct = Math.round(battle.winProbHigher * 100);
              const loPct = 100 - hiPct;
              return (
                <article
                  key={`${battle.higher.id}-${battle.lower.id}`}
                  className={styles.battleCard}
                >
                  <div className={styles.battleTop}>
                    <div className={styles.battleTopLeft}>
                      <span className={styles.battleRanks}>
                        #{battle.higher.rank} vs #{battle.lower.rank}
                      </span>
                      <span className={styles.battleGapPill}>
                        {battle.gap.toFixed(1)} Aura gap
                      </span>
                    </div>
                    <Link href={battle.compareHref} className={styles.battleCompareLink}>
                      Compare →
                    </Link>
                  </div>

                  <div className={styles.battleMatchup}>
                    <Link href={`/company/${battle.higher.id}`} className={styles.battleSide}>
                      <Logo company={battle.higher} size={28} />
                      <div className={styles.battleCompanyInfo}>
                        <span className={styles.battleCompanyName}>{battle.higher.name}</span>
                        <span className={styles.battleCompanyAura}>
                          {formatAura(battle.higher.elo)} Aura
                        </span>
                      </div>
                    </Link>

                    <span className={styles.battleVs}>vs</span>

                    <Link
                      href={`/company/${battle.lower.id}`}
                      className={`${styles.battleSide} ${styles.battleSideRight}`}
                    >
                      <Logo company={battle.lower} size={28} />
                      <div className={styles.battleCompanyInfo}>
                        <span className={styles.battleCompanyName}>{battle.lower.name}</span>
                        <span className={styles.battleCompanyAura}>
                          {formatAura(battle.lower.elo)} Aura
                        </span>
                      </div>
                    </Link>
                  </div>

                  <div className={styles.battleProbBlock}>
                    <div className={styles.battleProbTrack} aria-hidden="true">
                      <div className={styles.battleProbLeft} style={{ width: `${hiPct}%` }} />
                      <div className={styles.battleProbRight} style={{ width: `${loPct}%` }} />
                    </div>
                    <div className={styles.battleProbLabels}>
                      <span>{hiPct}% odds</span>
                      <span>{loPct}% odds</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={styles.panel}>
            <div className={styles.emptyPanel}>
              No adjacent ranked pairs are currently within 15 Aura.
            </div>
          </div>
        )}
      </section>

      {/* Bottom Split: Most Divided Opinions + Calibrating / Newest Entrants */}
      <section className={styles.bottomGrid} aria-label="Community Splits and New Entrants">
        {/* Most Divided Opinions */}
        <div className={styles.panel} data-testid="pulse-divided">
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Most Divided Opinions</h2>
            <span className={styles.panelMeta}>Closest to 50/50 split</span>
          </div>

          {digest.mostDivided.length > 0 ? (
            <>
              <div className={styles.dividedTableHead} aria-hidden="true">
                <span>Company</span>
                <span className={styles.dividedColRight}>W–L</span>
                <span className={styles.dividedSplitCol}>Split</span>
                <span className={styles.dividedColRight}>Win %</span>
              </div>
              <div>
                {digest.mostDivided.map(item => {
                  const pct = item.winRate * 100;
                  return (
                    <Link
                      key={item.company.id}
                      href={`/company/${item.company.id}`}
                      className={styles.dividedRow}
                    >
                      <div className={styles.dividedCompany}>
                        <span className={styles.moverRank}>#{item.company.rank}</span>
                        <Logo company={item.company} size={24} />
                        <span className={styles.moverName}>{item.company.name}</span>
                      </div>
                      <span className={styles.dividedRecord}>
                        {item.company.wins.toLocaleString('en-US')}–
                        {item.company.losses.toLocaleString('en-US')}
                      </span>
                      <div
                        className={`${styles.splitBarWrap} ${styles.dividedSplitCol}`}
                        aria-hidden="true"
                      >
                        <div className={styles.splitBarFill} style={{ width: `${pct}%` }} />
                        <span className={styles.splitBarMid} />
                      </div>
                      <span className={styles.dividedPct}>{pct.toFixed(1)}%</span>
                    </Link>
                  );
                })}
              </div>
            </>
          ) : (
            <div className={styles.emptyPanel}>Not enough matchup history yet.</div>
          )}
        </div>

        {/* Calibrating / Newest Entrants Rail */}
        <div className={styles.panel} data-testid="pulse-calibrating">
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Calibrating / Newest Entrants</h2>
            <span className={styles.panelMeta}>Lowest games</span>
          </div>

          {digest.calibratingOrNew.length > 0 ? (
            <div className={styles.entrantList}>
              {digest.calibratingOrNew.map(entry => {
                const badgeClass =
                  entry.status === 'new'
                    ? styles.statusNew
                    : entry.status === 'calibrating'
                      ? styles.statusCalibrating
                      : styles.statusActive;
                const badgeLabel =
                  entry.status === 'new'
                    ? 'New'
                    : entry.status === 'calibrating'
                      ? 'Calibrating'
                      : 'Settling';
                return (
                  <Link
                    key={entry.company.id}
                    href={`/company/${entry.company.id}`}
                    className={styles.entrantRow}
                  >
                    <div className={styles.entrantLeft}>
                      <Logo company={entry.company} size={26} />
                      <div className={styles.moverInfo}>
                        <span className={styles.moverName}>{entry.company.name}</span>
                        <span className={styles.moverMeta}>
                          {entry.rank ? `#${entry.rank}` : 'Unranked'}
                          {entry.company.indexSe != null
                            ? ` · ±${entry.company.indexSe.toFixed(1)} SE`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <div className={styles.entrantRight}>
                      <span className={styles.entrantGames}>
                        {entry.company.games.toLocaleString('en-US')} g
                      </span>
                      <span className={`${styles.statusBadge} ${badgeClass}`}>
                        {badgeLabel}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className={styles.emptyPanel}>No entrants calibrating right now.</div>
          )}
        </div>
      </section>
    </div>
  );
}
