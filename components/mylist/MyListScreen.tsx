'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useShell } from '@/components/Shell';
import { TierEmblem } from '@/components/TierEmblem';
import { Logo } from '@/components/Logo';
import { SectorPill } from '@/components/SectorPill';
import { useSectors } from '@/lib/sectors-context';
import {
  clearVoteHistory,
  computePersonalStats,
  type PersonalTier,
} from '@/lib/voteHistory';
import {
  exportTasteCardPng,
  formatTasteSummaryText,
  type TasteCardInput,
} from '@/lib/tasteCard';
import styles from './mylist.module.css';

const MIN_VOTES_TO_UNLOCK = 3;
const TIERS: PersonalTier[] = ['S', 'A', 'B', 'C', 'D'];

// Track client-side clear timestamp across SPA navigations even when Shell
// does not expose `reset` on its context value.
let lastClearedAt: number | null = null;

function fallbackCompanyName(id: string): string {
  return id
    .split('-')
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function MyListScreen() {
  const shell = useShell();
  const { state } = shell;
  const sectors = useSectors();

  const [clearedAt, setClearedAt] = useState<number | null>(() => lastClearedAt);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const effectiveHistory = useMemo(() => {
    if (clearedAt === null) return state.history;
    return state.history.filter(v => v.ts > clearedAt);
  }, [state.history, clearedAt]);

  const stats = useMemo(
    () => computePersonalStats(effectiveHistory, state.companies),
    [effectiveHistory, state.companies],
  );

  const sectorById = useMemo(() => {
    const map = new Map(sectors.map(s => [s.id, s]));
    return map;
  }, [sectors]);

  const topSector = stats.sectorAffinity[0] ?? null;
  const topSectorMeta = topSector ? sectorById.get(topSector.sectorId) ?? null : null;
  const topSectorLabel = topSectorMeta?.label ?? (topSector ? topSector.sectorId : null);

  const tasteCardInput = useMemo<TasteCardInput>(() => {
    const topPicks = stats.rankedCompanies.slice(0, 5).map((rec, i) => {
      const company = state.companies[rec.companyId];
      const primarySectorId = company?.sectors[0];
      const sectorLabel = primarySectorId
        ? (sectorById.get(primarySectorId)?.label ?? primarySectorId)
        : null;
      return {
        rank: i + 1,
        name: company?.name ?? fallbackCompanyName(rec.companyId),
        tier: rec.tier,
        wins: rec.wins,
        losses: rec.losses,
        sectorLabel,
      };
    });

    return {
      totalVotes: stats.totalVotes,
      uniqueCompanies: stats.uniqueCompanies,
      crowdAgreementPct: stats.crowdAgreementPct,
      upsetCount: stats.upsetCount,
      topSectorLabel,
      topSectorWinRate: topSector ? topSector.winRate : null,
      topPicks,
      tierCounts: {
        S: stats.tiers.S.length,
        A: stats.tiers.A.length,
        B: stats.tiers.B.length,
        C: stats.tiers.C.length,
        D: stats.tiers.D.length,
      },
    };
  }, [stats, state.companies, sectorById, topSector, topSectorLabel]);

  const handleExportPng = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      await exportTasteCardPng(tasteCardInput, 'tierboard-my-list.png');
    } catch {
      setExportError('Could not generate PNG in this browser.');
    } finally {
      setExporting(false);
    }
  };

  const handleCopySummary = async () => {
    const tiersForText: Record<PersonalTier, { name: string; wins: number; losses: number }[]> = {
      S: [],
      A: [],
      B: [],
      C: [],
      D: [],
    };
    for (const tier of TIERS) {
      tiersForText[tier] = stats.tiers[tier].map(rec => ({
        name: state.companies[rec.companyId]?.name ?? fallbackCompanyName(rec.companyId),
        wins: rec.wins,
        losses: rec.losses,
      }));
    }

    const summary = formatTasteSummaryText(tasteCardInput, tiersForText);

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summary);
      } else {
        const ta = document.createElement('textarea');
        ta.value = summary;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 2200);
    } catch {
      setExportError('Clipboard permission unavailable.');
    }
  };

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => setConfirmClear(false), 5000);
      return;
    }

    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    setConfirmClear(false);
    clearVoteHistory();

    const maybeReset = (shell as { reset?: () => void }).reset;
    if (typeof maybeReset === 'function') {
      maybeReset();
    }

    const now = Date.now();
    lastClearedAt = now;
    setClearedAt(now);
  };

  const handleCancelClear = () => {
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    setConfirmClear(false);
  };

  if (!state.loaded) {
    return (
      <div className={styles.page} aria-busy="true">
        <div className={styles.skeletonCard}>
          <div className={styles.skeletonBar} style={{ width: '160px', height: '12px' }} />
          <div className={styles.skeletonBar} style={{ width: '260px', height: '26px' }} />
          <div className={styles.skeletonBar} style={{ width: '100%', height: '84px' }} />
          <div className={styles.skeletonBar} style={{ width: '100%', height: '220px' }} />
        </div>
      </div>
    );
  }

  // Low-data / Empty state (< 3 votes)
  if (effectiveHistory.length < MIN_VOTES_TO_UNLOCK) {
    const count = effectiveHistory.length;
    const remaining = MIN_VOTES_TO_UNLOCK - count;
    const pct = Math.min(100, Math.round((count / MIN_VOTES_TO_UNLOCK) * 100));

    return (
      <div className={styles.emptyWrap}>
        <section className={styles.emptyCard} aria-labelledby="mylist-empty-title">
          <div className={styles.emptyHead}>
            <span className={styles.eyebrow}>PERSONAL TIER LIST</span>
            <h1 id="mylist-empty-title" className={styles.emptyTitle}>
              Build your personal tier list
            </h1>
            <p className={styles.emptyDesc}>
              Vote on head-to-head matchups to generate your personal S–D tiers, measure how often
              you agree with the crowd, and export a shareable PNG taste card.
            </p>
          </div>

          <div className={styles.progressBlock}>
            <div className={styles.progressMeta}>
              <span className={styles.progressCount} data-testid="mylist-progress-count">
                {count} of {MIN_VOTES_TO_UNLOCK} votes cast
              </span>
              <span className={styles.progressHint}>
                {remaining} more to unlock
              </span>
            </div>
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-valuenow={count}
              aria-valuemin={0}
              aria-valuemax={MIN_VOTES_TO_UNLOCK}
              aria-label="Votes cast toward unlocking personal tier list"
            >
              <div className={styles.progressFill} style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className={styles.emptyFooter}>
            <Link href="/" className={styles.primaryCta}>
              Vote to build your tier list →
            </Link>
            <span className={styles.emptyLocalNote}>Stored locally · no account</span>
          </div>
        </section>
      </div>
    );
  }

  // Populated state (>= 3 votes)
  return (
    <div className={styles.page}>
      {/* Editorial Header + Actions Bar */}
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <span className={styles.eyebrow}>PERSONAL RANKING · LOCAL BROWSER STATE</span>
          <h1 className={styles.title}>My Tier List</h1>
          <p className={styles.subtitle}>
            Your personal S–D tiers from head-to-head votes, compared with the global board.
          </p>
        </div>

        <div className={styles.actions} role="toolbar" aria-label="Tier list actions">
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={handleExportPng}
            disabled={exporting}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M8 2.25v7.5m0 0L5.25 7M8 9.75L10.75 7M2.75 11.75v1.5h10.5v-1.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{exporting ? 'Exporting…' : 'Export PNG'}</span>
          </button>

          <button
            type="button"
            className={`${styles.btnSecondary} ${copied ? styles.btnSecondaryCopied : ''}`}
            onClick={handleCopySummary}
          >
            {copied ? 'Copied' : 'Copy Summary'}
          </button>

          <button
            type="button"
            className={`${styles.btnDangerGhost} ${confirmClear ? styles.btnDangerConfirm : ''}`}
            onClick={handleClearClick}
          >
            {confirmClear ? 'Confirm clear?' : 'Clear history'}
          </button>

          {confirmClear && (
            <button
              type="button"
              className={styles.btnCancelInline}
              onClick={handleCancelClear}
            >
              Cancel
            </button>
          )}
        </div>
      </header>

      {exportError && (
        <p className={styles.actionError} role="alert">
          {exportError}
        </p>
      )}

      {/* 4-Card KPI Summary Strip */}
      <section className={styles.kpiGrid} aria-label="Personal voting statistics" data-testid="kpi-strip">
        <div className={styles.kpiCard} data-testid="kpi-votes-cast">
          <span className={styles.kpiLabel}>Votes Cast</span>
          <span className={styles.kpiValue}>{stats.totalVotes}</span>
          <span className={styles.kpiSub}>
            {stats.uniqueCompanies} {stats.uniqueCompanies === 1 ? 'company' : 'companies'} ranked
          </span>
        </div>

        <div className={styles.kpiCard} data-testid="kpi-crowd-agreement">
          <span className={styles.kpiLabel}>Crowd Agreement</span>
          <span className={styles.kpiValue}>
            {stats.crowdAgreementPct !== null ? `${stats.crowdAgreementPct.toFixed(1)}%` : '—'}
          </span>
          <span className={styles.kpiSub}>vs global rank</span>
        </div>

        <div className={styles.kpiCard} data-testid="kpi-upsets">
          <span className={styles.kpiLabel}>Hot Takes / Upsets</span>
          <span
            className={`${styles.kpiValue} ${stats.upsetCount > 0 ? styles.kpiValueAmber : ''}`}
          >
            {stats.upsetCount}
          </span>
          <span className={styles.kpiSub}>underdog picks (&lt;40%)</span>
        </div>

        <div className={styles.kpiCard} data-testid="kpi-top-sector">
          <span className={styles.kpiLabel}>Top Sector</span>
          <span className={`${styles.kpiValue} ${styles.kpiValueSans}`}>
            {topSectorLabel ?? '—'}
          </span>
          <span className={styles.kpiSub}>
            {topSector
              ? `${Math.round(topSector.winRate * 100)}% win · ${topSector.appearances} votes`
              : 'need 2+ matchups'}
          </span>
        </div>
      </section>

      {/* Stacked Personal S / A / B / C / D Tier Rows */}
      <section className={styles.sectionCard} aria-label="Personal tier breakdown" data-testid="tier-rows">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Personal Tiers</h2>
          <span className={styles.sectionMeta}>
            S ≥80% · A ≥60% · B ≥40% · C ≥20% · D &lt;20%
          </span>
        </div>

        <div className={styles.tierList}>
          {TIERS.map(tier => {
            const entries = stats.tiers[tier];
            return (
              <div key={tier} className={styles.tierRow} data-tier={tier}>
                <div className={styles.tierRail}>
                  <TierEmblem tier={tier} size={30} />
                  <span className={styles.tierCount}>{entries.length}</span>
                </div>

                <div className={styles.tierChips}>
                  {entries.length === 0 ? (
                    <span className={styles.tierEmpty}>—</span>
                  ) : (
                    entries.map(rec => {
                      const company = state.companies[rec.companyId];
                      const displayCompany = company ?? {
                        id: rec.companyId,
                        name: fallbackCompanyName(rec.companyId),
                        logoUrl: null,
                      };
                      return (
                        <Link
                          key={rec.companyId}
                          href={`/company/${rec.companyId}`}
                          className={styles.companyChip}
                        >
                          <Logo company={displayCompany} size={20} />
                          <span className={styles.chipName}>{displayCompany.name}</span>
                          <span className={styles.chipRecord}>
                            {rec.wins}–{rec.losses}
                          </span>
                        </Link>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Favorite Sectors Horizontal Bar Breakdown */}
      <section
        className={styles.sectionCard}
        aria-label="Favorite sectors breakdown"
        data-testid="favorite-sectors"
      >
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Favorite Sectors</h2>
          <span className={styles.sectionMeta}>Win rate across sectors with 2+ appearances</span>
        </div>

        <div className={styles.sectorBody}>
          {stats.sectorAffinity.length === 0 ? (
            <p className={styles.sectorEmpty}>
              Cast a few more votes across companies to surface your sector affinity.
            </p>
          ) : (
            stats.sectorAffinity.map(item => {
              const sector = sectorById.get(item.sectorId);
              const pct = Math.round(item.winRate * 100);
              return (
                <div key={item.sectorId} className={styles.sectorRow} data-sector={item.sectorId}>
                  <div className={styles.sectorLabelCell}>
                    {sector ? (
                      <SectorPill sectorId={item.sectorId} size="sm" />
                    ) : (
                      <span className={styles.sectorFallback}>{item.sectorId}</span>
                    )}
                  </div>

                  <div className={styles.sectorTrack} aria-hidden="true">
                    <div
                      className={styles.sectorFill}
                      style={{
                        width: `${pct}%`,
                        background: sector?.fg ?? 'var(--accent)',
                      }}
                    />
                  </div>

                  <div className={styles.sectorStats}>
                    <span className={styles.sectorPct}>{pct}%</span>
                    <span className={styles.sectorVotes}>
                      {item.appearances} {item.appearances === 1 ? 'vote' : 'votes'}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Bottom editorial utility strip */}
      <div className={styles.bottomBar}>
        <span>Saved locally in this browser · max 500 recent votes</span>
        <div className={styles.bottomLinks}>
          <Link href="/" className={styles.bottomLink}>
            Keep voting →
          </Link>
          <Link href="/board" className={styles.bottomLink}>
            Global board
          </Link>
        </div>
      </div>
    </div>
  );
}
