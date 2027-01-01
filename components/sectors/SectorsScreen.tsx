'use client';

import { useMemo, useState, Fragment } from 'react';
import Link from 'next/link';
import { useShell } from '@/components/Shell';
import { useSectors } from '@/lib/sectors-context';
import { SectorPill } from '@/components/SectorPill';
import { Logo } from '@/components/Logo';
import { TierEmblem } from '@/components/TierEmblem';
import { tierFor } from '@/lib/tier';
import { isRanked, winProbability } from '@/lib/company';
import {
  computeSectorReport,
  sortSectorStats,
  pickSectorHighlights,
  STAGE_KEYS,
  POLICY_KEYS,
  MOMENTUM_CUTOFF,
  type SectorSortKey,
  type SortDir,
  type SectorStats,
} from '@/lib/sectors';
import type { CompanyStage, WorkPolicy } from '@/lib/types';
import { SectorDistribution } from './SectorDistribution';
import styles from './sectors.module.css';

const SORT_OPTIONS: { key: SectorSortKey; label: string }[] = [
  { key: 'avgElo', label: 'Avg Aura' },
  { key: 'medianElo', label: 'Median Aura' },
  { key: 'topLeader', label: 'Top Leader' },
  { key: 'avgDelta24h', label: '24h Momentum' },
  { key: 'rankedCount', label: 'Companies' },
];

const STAGE_COLOR: Record<CompanyStage, string> = {
  Public: 'oklch(0.62 0.14 250)',
  Late: 'oklch(0.60 0.15 290)',
  Growth: 'oklch(0.62 0.14 155)',
  Early: 'oklch(0.68 0.14 75)',
  Private: 'oklch(0.55 0.02 290)',
  Subsidiary: 'oklch(0.62 0.11 210)',
};

const POLICY_COLOR: Record<WorkPolicy, string> = {
  'In-Office': 'oklch(0.58 0.13 25)',
  Hybrid: 'oklch(0.60 0.13 250)',
  Remote: 'oklch(0.58 0.14 150)',
};

function formatDelta(val: number | null): {
  text: string;
  symbol: string;
  tone: 'up' | 'down' | 'flat';
} {
  if (val === null) return { text: '—', symbol: '', tone: 'flat' };
  if (val > MOMENTUM_CUTOFF) {
    return { text: `+${val.toFixed(1)}`, symbol: '▲', tone: 'up' };
  }
  if (val < -MOMENTUM_CUTOFF) {
    return { text: `−${Math.abs(val).toFixed(1)}`, symbol: '▼', tone: 'down' };
  }
  return { text: '0.0', symbol: '—', tone: 'flat' };
}

function summarizeStages(row: SectorStats): {
  segments: { stage: CompanyStage; count: number; pct: number }[];
  label: string;
} {
  const entries = STAGE_KEYS.map(stage => ({
    stage,
    count: row.stageBreakdown[stage],
  })).filter(e => e.count > 0);

  const total = entries.reduce((sum, e) => sum + e.count, 0);
  if (total === 0) return { segments: [], label: 'Stage n/a' };

  const sorted = [...entries].sort((a, b) => b.count - a.count);
  const segments = sorted.map(e => ({
    ...e,
    pct: (e.count / total) * 100,
  }));

  const topTwo = segments
    .slice(0, 2)
    .map(s => `${Math.round(s.pct)}% ${s.stage}`)
    .join(' · ');

  return { segments, label: topTwo };
}

function summarizePolicies(row: SectorStats): string | null {
  const entries = POLICY_KEYS.map(policy => ({
    policy,
    count: row.policyBreakdown[policy],
  })).filter(e => e.count > 0);

  const total = entries.reduce((sum, e) => sum + e.count, 0);
  if (total === 0) return null;

  const sorted = [...entries].sort((a, b) => b.count - a.count);
  return sorted
    .slice(0, 2)
    .map(e => `${Math.round((e.count / total) * 100)}% ${e.policy}`)
    .join(' · ');
}

function stageClassName(stage: CompanyStage | null | undefined): string {
  if (!stage) return 'stage-tag';
  return `stage-tag stage-tag--${stage.toLowerCase()}`;
}

export function SectorsScreen() {
  const { state } = useShell();
  const sectors = useSectors();

  const [sortBy, setSortBy] = useState<SectorSortKey>('avgElo');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [hideLowSample, setHideLowSample] = useState(false);
  const [expandedSectorId, setExpandedSectorId] = useState<string | null>(null);

  const report = useMemo(
    () =>
      computeSectorReport(state.companies, sectors, {
        isRanked,
        winProbability,
      }),
    [state.companies, sectors],
  );

  const visibleRows = useMemo(() => {
    const filtered = hideLowSample
      ? report.rows.filter(r => !r.lowSample)
      : report.rows.filter(r => r.rankedCount > 0);
    return sortSectorStats(filtered, sortBy, sortDir);
  }, [report.rows, hideLowSample, sortBy, sortDir]);

  const highlights = useMemo(
    () => pickSectorHighlights(visibleRows),
    [visibleRows],
  );

  const handleSortClick = (key: SectorSortKey) => {
    if (sortBy === key) {
      setSortDir(prev => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(key);
      setSortDir('desc');
    }
  };

  const toggleExpand = (sectorId: string) => {
    setExpandedSectorId(prev => (prev === sectorId ? null : sectorId));
  };

  const globalMinLabel = Math.round(report.globalMinElo);
  const globalMaxLabel = Math.round(report.globalMaxElo);

  return (
    <section className={styles.page} aria-label="Sector Power Rankings">
      {/* Editorial Header */}
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <span className={styles.eyebrow}>Macro Index · Sector Analytics</span>
          <h1 className={styles.title}>Sector Power Rankings</h1>
          <p className={styles.subtitle}>
            Cross-sector Prestige Aura distributions, 24-hour momentum, and composition across
            ranked tech companies. Unranked entries with zero scored games are excluded.
          </p>
        </div>
        <div className={styles.headerStats}>
          <div className={styles.headerStat}>
            <span className={styles.headerStatVal}>
              {state.loaded && report.globalMedianElo !== null
                ? Math.round(report.globalMedianElo)
                : '—'}
            </span>
            <span className={styles.headerStatLabel}>Field Median</span>
          </div>
          <div className={styles.headerStat}>
            <span className={styles.headerStatVal}>
              {state.loaded ? report.totalRankedCompanies : '—'}
            </span>
            <span className={styles.headerStatLabel}>Ranked Cos</span>
          </div>
        </div>
      </header>

      {/* Top 4-Card KPI Summary Strip */}
      <div className={styles.kpiGrid} role="region" aria-label="Sector KPI Summary">
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Highest Avg Sector</span>
          {state.loaded && highlights.highestAvg ? (
            <>
              <div className={styles.kpiMain}>
                <SectorPill sectorId={highlights.highestAvg.sector.id} size="md" />
                <span className={styles.kpiNum}>
                  {highlights.highestAvg.avgElo !== null
                    ? Math.round(highlights.highestAvg.avgElo)
                    : '—'}
                </span>
              </div>
              <span className={styles.kpiSub}>
                Med{' '}
                {highlights.highestAvg.medianElo !== null
                  ? Math.round(highlights.highestAvg.medianElo)
                  : '—'}
                {highlights.highestAvg.vsFieldWinProb !== null
                  ? ` · ${Math.round(highlights.highestAvg.vsFieldWinProb * 100)}% vs field`
                  : ''}
              </span>
            </>
          ) : (
            <div className="skeleton" style={{ width: '75%', height: 24 }} />
          )}
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Fastest 24h Momentum</span>
          {state.loaded && highlights.fastestMomentum ? (
            (() => {
              const d = formatDelta(highlights.fastestMomentum.avgDelta24h);
              return (
                <>
                  <div className={styles.kpiMain}>
                    <SectorPill sectorId={highlights.fastestMomentum.sector.id} size="md" />
                    <span
                      className={`${styles.kpiNum} ${
                        d.tone === 'up'
                          ? styles.kpiNumUp
                          : d.tone === 'down'
                            ? styles.kpiNumDown
                            : ''
                      }`}
                    >
                      {d.symbol && (
                        <span className={styles.kpiSym} aria-hidden="true">
                          {d.symbol}
                        </span>
                      )}
                      <span>{d.text}</span>
                    </span>
                  </div>
                  <span className={styles.kpiSub}>
                    {highlights.fastestMomentum.risingCount} rising ·{' '}
                    {highlights.fastestMomentum.fallingCount} falling
                  </span>
                </>
              );
            })()
          ) : (
            <div className="skeleton" style={{ width: '75%', height: 24 }} />
          )}
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Widest Spread</span>
          {state.loaded && highlights.widestSpread ? (
            <>
              <div className={styles.kpiMain}>
                <SectorPill sectorId={highlights.widestSpread.sector.id} size="md" />
                <span className={styles.kpiNum}>
                  {highlights.widestSpread.spread !== null
                    ? `${Math.round(highlights.widestSpread.spread)} pts`
                    : '—'}
                </span>
              </div>
              <span className={styles.kpiSub}>
                {highlights.widestSpread.minElo !== null &&
                highlights.widestSpread.maxElo !== null
                  ? `${Math.round(highlights.widestSpread.minElo)} – ${Math.round(highlights.widestSpread.maxElo)} Aura`
                  : '—'}
              </span>
            </>
          ) : (
            <div className="skeleton" style={{ width: '75%', height: 24 }} />
          )}
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Sectors Indexed</span>
          {state.loaded ? (
            <>
              <div className={styles.kpiMain}>
                <span className={styles.kpiNum}>
                  {report.indexedSectorCount}
                  <span style={{ color: 'var(--text-dim)', fontSize: 15 }}>
                    /{report.totalSectorCount}
                  </span>
                </span>
              </div>
              <span className={styles.kpiSub}>
                {report.totalRankedCompanies} ranked · {visibleRows.length} shown
              </span>
            </>
          ) : (
            <div className="skeleton" style={{ width: '60%', height: 24 }} />
          )}
        </div>
      </div>

      {/* Sort & Filter Controls */}
      <div className={styles.controls}>
        <div className={styles.sortGroup} role="group" aria-label="Sort sectors">
          <span className={styles.sortPrefix}>Sort</span>
          {SORT_OPTIONS.map(opt => {
            const active = sortBy === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                className={`${styles.sortBtn} ${active ? styles.sortBtnActive : ''}`}
                aria-pressed={active}
                onClick={() => handleSortClick(opt.key)}
              >
                <span>{opt.label}</span>
                {active && (
                  <span className={styles.sortArrow} aria-hidden="true">
                    {sortDir === 'desc' ? '↓' : '↑'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className={styles.filterGroup}>
          <label className={styles.toggleLabel}>
            <input
              type="checkbox"
              checked={hideLowSample}
              onChange={e => setHideLowSample(e.target.checked)}
            />
            <span>Hide low-sample (&lt; 3)</span>
          </label>
          <span className={styles.shownCount}>
            <strong>{state.loaded ? visibleRows.length : '—'}</strong> sectors
          </span>
        </div>
      </div>

      {/* Main Power Rankings Table */}
      <div className={styles.tableCard}>
        <div className={styles.thead} aria-hidden="true">
          <div className={styles.th}>Rank</div>
          <div className={styles.th}>Sector</div>
          <div className={`${styles.th} ${styles.thRight}`}>Avg / Med</div>
          <div className={`${styles.th} ${styles.thAxis}`}>
            <span>Aura Distribution</span>
            {state.loaded && (
              <span className={styles.axisBounds}>
                {globalMinLabel} – {globalMaxLabel}
              </span>
            )}
          </div>
          <div className={`${styles.th} ${styles.thRight}`}>24h</div>
          <div className={styles.th}>Leaders</div>
          <div className={styles.th}>Stage / Policy</div>
          <div className={styles.th} />
        </div>

        {!state.loaded ? (
          <div>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className={styles.skeletonRow} aria-hidden="true">
                <div className="skeleton" style={{ width: 24, height: 14 }} />
                <div className="skeleton" style={{ width: 96, height: 22 }} />
                <div className="skeleton" style={{ width: 64, height: 22, marginLeft: 'auto' }} />
              </div>
            ))}
          </div>
        ) : visibleRows.length === 0 ? (
          <div className={styles.emptyState}>
            No sectors match the current filter. Try unchecking &ldquo;Hide low-sample (&lt; 3)&rdquo;.
          </div>
        ) : (
          <div role="list" aria-label="Sector rankings list">
            {visibleRows.map((row, idx) => {
              const isExpanded = expandedSectorId === row.sector.id;
              const delta = formatDelta(row.avgDelta24h);
              const stageSummary = summarizeStages(row);
              const policySummary = summarizePolicies(row);
              const winPct =
                row.vsFieldWinProb !== null
                  ? Math.round(row.vsFieldWinProb * 100)
                  : null;

              return (
                <div
                  key={row.sector.id}
                  className={styles.rowGroup}
                  role="listitem"
                  data-sector-id={row.sector.id}
                >
                  <div
                    className={`${styles.row} ${isExpanded ? styles.rowExpanded : ''}`}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isExpanded}
                    aria-label={`${row.sector.label}, ranked #${idx + 1}, ${row.rankedCount} ranked companies`}
                    onClick={() => toggleExpand(row.sector.id)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleExpand(row.sector.id);
                      }
                    }}
                  >
                    {/* Rank */}
                    <div
                      className={`${styles.cellRank} ${
                        row.rankedCount === 0 ? styles.cellRankDim : ''
                      }`}
                    >
                      #{idx + 1}
                    </div>

                    {/* Sector Pill + Count */}
                    <div className={styles.cellSector}>
                      <SectorPill sectorId={row.sector.id} size="md" />
                      <div className={styles.sectorMeta}>
                        <span>{row.rankedCount} ranked</span>
                        {row.lowSample && (
                          <span className={styles.lowSampleBadge}>Low n</span>
                        )}
                      </div>
                    </div>

                    {/* Avg / Median Aura */}
                    <div className={styles.cellElo}>
                      <span className={styles.eloPrimary}>
                        {row.avgElo !== null ? Math.round(row.avgElo) : '—'}
                      </span>
                      <span className={styles.eloSecondary}>
                        med {row.medianElo !== null ? Math.round(row.medianElo) : '—'}
                      </span>
                    </div>

                    {/* Shared-Axis Distribution SVG */}
                    <div className={styles.cellDist}>
                      <SectorDistribution
                        minElo={row.minElo}
                        p25={row.p25}
                        medianElo={row.medianElo}
                        p75={row.p75}
                        maxElo={row.maxElo}
                        globalMinElo={report.globalMinElo}
                        globalMaxElo={report.globalMaxElo}
                        globalMedianElo={report.globalMedianElo}
                        accentFg={row.sector.fg}
                        accentTint={row.sector.tint}
                        sectorLabel={row.sector.label}
                      />
                      <div className={styles.distMeta}>
                        <span>
                          {row.minElo !== null && row.maxElo !== null
                            ? `${Math.round(row.minElo)}–${Math.round(row.maxElo)}`
                            : '—'}
                        </span>
                        <span>{winPct !== null ? `${winPct}% vs field` : ''}</span>
                      </div>
                    </div>

                    {/* 24h Momentum */}
                    <div className={styles.cellDelta}>
                      <span
                        className={`${styles.deltaMain} ${
                          delta.tone === 'up'
                            ? styles.deltaUp
                            : delta.tone === 'down'
                              ? styles.deltaDown
                              : styles.deltaFlat
                        }`}
                      >
                        {delta.symbol && (
                          <span className={styles.deltaSym}>{delta.symbol}</span>
                        )}
                        <span>{delta.text}</span>
                      </span>
                      <span className={styles.deltaBreadth}>
                        {row.risingCount}↑ {row.fallingCount}↓
                      </span>
                    </div>

                    {/* Top-3 Leader Logos */}
                    <div
                      className={styles.cellLeaders}
                      onClick={e => e.stopPropagation()}
                    >
                      {row.top3.map(leader => (
                        <Link
                          key={leader.id}
                          href={`/company/${leader.id}`}
                          className={styles.leaderLink}
                          title={`${leader.name} (${Math.round(leader.elo)} Aura)`}
                          aria-label={`${leader.name} profile`}
                        >
                          <Logo company={leader} size={26} />
                        </Link>
                      ))}
                    </div>

                    {/* Compact Stacked Stage / Policy Summary */}
                    <div className={styles.cellMix}>
                      <div className={styles.mixBar} aria-hidden="true">
                        {stageSummary.segments.map(seg => (
                          <span
                            key={seg.stage}
                            className={styles.mixSeg}
                            style={{
                              width: `${seg.pct}%`,
                              background: STAGE_COLOR[seg.stage],
                            }}
                          />
                        ))}
                      </div>
                      <span className={styles.mixLabel}>{stageSummary.label}</span>
                      {policySummary && (
                        <span className={styles.mixPolicy}>{policySummary}</span>
                      )}
                    </div>

                    {/* Expand indicator */}
                    <div className={styles.cellChevron}>
                      <span
                        className={`${styles.expandBtn} ${
                          isExpanded ? styles.expandBtnOpen : ''
                        }`}
                        aria-hidden="true"
                      >
                        ▾
                      </span>
                    </div>
                  </div>

                  {/* Expanded Inline Sector Roster */}
                  {isExpanded && (
                    <div
                      className={styles.rosterPanel}
                      data-testid={`sector-roster-${row.sector.id}`}
                    >
                      <div className={styles.rosterHeader}>
                        <div className={styles.rosterTitleGroup}>
                          <h2 className={styles.rosterTitle}>
                            {row.sector.label} Sector Roster
                          </h2>
                          <span className={styles.rosterMeta}>
                            Top {Math.min(10, row.rankedCount)} of {row.rankedCount} ranked ·
                            Median {row.medianElo !== null ? Math.round(row.medianElo) : '—'}
                            {winPct !== null ? ` · ${winPct}% expected win vs field` : ''}
                          </span>
                        </div>
                        <div className={styles.rosterLinks}>
                          <Link
                            href={`/arena/${row.sector.id}`}
                            className={styles.rosterLinkPrimary}
                          >
                            Enter {row.sector.label} Arena →
                          </Link>
                          <Link href="/board" className={styles.rosterLinkGhost}>
                            Full Board →
                          </Link>
                        </div>
                      </div>

                      {/* Stage & Policy chips */}
                      <div className={styles.rosterBreakdowns}>
                        {STAGE_KEYS.filter(k => row.stageBreakdown[k] > 0).map(stage => (
                          <span key={stage} className={styles.breakdownChip}>
                            <span
                              className={styles.breakdownDot}
                              style={{ background: STAGE_COLOR[stage] }}
                            />
                            {stage}: {row.stageBreakdown[stage]}
                          </span>
                        ))}
                        {POLICY_KEYS.filter(k => row.policyBreakdown[k] > 0).map(policy => (
                          <span key={policy} className={styles.breakdownChip}>
                            <span
                              className={styles.breakdownDot}
                              style={{ background: POLICY_COLOR[policy] }}
                            />
                            {policy}: {row.policyBreakdown[policy]}
                          </span>
                        ))}
                      </div>

                      {/* Top 10 Ranked Companies in Sector */}
                      <div className={styles.rosterTable}>
                        <div className={styles.rosterThead} aria-hidden="true">
                          <div className={styles.th}># / Tier</div>
                          <div className={styles.th}>Company</div>
                          <div className={`${styles.th} ${styles.thRight}`}>Aura</div>
                          <div className={`${styles.th} ${styles.thRight}`}>vs Field</div>
                          <div className={styles.th}>Stage</div>
                          <div className={styles.th}>HQ</div>
                        </div>
                        {row.rankedCompanies.slice(0, 10).map((company, cIdx) => {
                          const globalRank = company.rank ?? cIdx + 1;
                          const companyWinPct =
                            report.globalMedianElo !== null
                              ? Math.round(
                                  winProbability(company.elo, report.globalMedianElo) * 100,
                                )
                              : null;

                          return (
                            <Fragment key={company.id}>
                              <Link
                                href={`/company/${company.id}`}
                                className={styles.rosterRow}
                              >
                                <div className={styles.rosterRankCell}>
                                  <span>#{cIdx + 1}</span>
                                  <TierEmblem tier={tierFor(globalRank)} size={20} />
                                </div>

                                <div className={styles.rosterCoCell}>
                                  <Logo company={company} size={24} />
                                  <div className={styles.rosterCoText}>
                                    <span className={styles.rosterCoName}>
                                      {company.name}
                                    </span>
                                    <span className={styles.rosterCoMobileSub}>
                                      {[
                                        company.stage,
                                        company.hqCity,
                                        companyWinPct !== null
                                          ? `${companyWinPct}% vs field`
                                          : null,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </span>
                                  </div>
                                </div>

                                <div className={styles.rosterNum}>
                                  {Math.round(company.elo)}
                                </div>

                                <div
                                  className={`${styles.rosterNum} ${styles.rosterWinCell} ${
                                    companyWinPct !== null && companyWinPct > 50
                                      ? styles.rosterWinUp
                                      : companyWinPct !== null && companyWinPct < 50
                                        ? styles.rosterWinDown
                                        : ''
                                  }`}
                                >
                                  {companyWinPct !== null ? `${companyWinPct}%` : '—'}
                                </div>

                                <div className={styles.rosterStageCell}>
                                  {company.stage ? (
                                    <span className={stageClassName(company.stage)}>
                                      {company.stage}
                                    </span>
                                  ) : (
                                    <span className="cell-empty">—</span>
                                  )}
                                </div>

                                <div className={styles.rosterHq}>
                                  {company.hqCity ?? '—'}
                                </div>
                              </Link>
                            </Fragment>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
