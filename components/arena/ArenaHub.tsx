'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { useSectors } from '@/lib/sectors-context';
import { tierFor } from '@/lib/tier';
import {
  getArenaModeStats,
  getArenaModes,
  getArenaPool,
  getFeaturedArenaModes,
  readArenaStats,
  type ArenaMode,
  type ArenaStatsMap,
} from '@/lib/arena';
import type { CompanyState, StoreState } from '@/lib/types';
import styles from './arena.module.css';

interface ArenaHubProps {
  state: StoreState;
}

type HubFilter = 'featured' | 'sectors';

interface HydratedArena {
  mode: ArenaMode;
  pool: CompanyState[];
}

function HubSkeletonGrid() {
  return (
    <div className={styles.hubGrid} aria-hidden="true">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className={styles.modeCard}>
          <div className={styles.modeCardTop}>
            <div className="skeleton" style={{ width: 68, height: 18, borderRadius: 4 }} />
            <div className="skeleton" style={{ width: 76, height: 14 }} />
          </div>
          <div className="skeleton" style={{ width: '62%', height: 20 }} />
          <div className="skeleton" style={{ width: '92%', height: 14 }} />
          <div className={styles.previewRow}>
            <div className={styles.previewLogos}>
              <div className="skeleton" style={{ width: 30, height: 30, borderRadius: 6 }} />
              <div className="skeleton" style={{ width: 30, height: 30, borderRadius: 6 }} />
              <div className="skeleton" style={{ width: 30, height: 30, borderRadius: 6 }} />
            </div>
            <div className="skeleton" style={{ width: 48, height: 14 }} />
          </div>
          <div className={styles.modeCardFoot}>
            <div className="skeleton" style={{ width: 120, height: 13 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ArenaHub({ state }: ArenaHubProps) {
  const sectors = useSectors();
  const [filter, setFilter] = useState<HubFilter>('featured');
  const [stats, setStats] = useState<ArenaStatsMap>({});

  useEffect(() => {
    setStats(readArenaStats());
  }, []);

  const allModes = useMemo(() => getArenaModes(sectors), [sectors]);
  const featuredModes = useMemo(() => getFeaturedArenaModes(sectors), [sectors]);
  const sectorModes = useMemo(
    () => allModes.filter(m => m.category === 'sector'),
    [allModes],
  );

  const hydratedById = useMemo(() => {
    const map = new Map<string, HydratedArena>();
    for (const mode of allModes) {
      map.set(mode.id, {
        mode,
        pool: getArenaPool(mode, state.companies, tierFor),
      });
    }
    return map;
  }, [allModes, state.companies]);

  const visibleItems = useMemo<HydratedArena[]>(() => {
    if (filter === 'featured') {
      return featuredModes
        .map(m => hydratedById.get(m.id))
        .filter((x): x is HydratedArena => Boolean(x));
    }
    // All Sectors: active pools (>= 2) first sorted by pool size desc, then sparse pools.
    return sectorModes
      .map(m => hydratedById.get(m.id))
      .filter((x): x is HydratedArena => Boolean(x))
      .sort((a, b) => {
        const aActive = a.pool.length >= 2 ? 1 : 0;
        const bActive = b.pool.length >= 2 ? 1 : 0;
        if (bActive !== aActive) return bActive - aActive;
        if (b.pool.length !== a.pool.length) return b.pool.length - a.pool.length;
        return a.mode.title.localeCompare(b.mode.title);
      });
  }, [filter, featuredModes, sectorModes, hydratedById]);

  const summary = useMemo(() => {
    let activeArenas = 0;
    for (const item of hydratedById.values()) {
      if (item.pool.length >= 2) activeArenas += 1;
    }
    let sessionVotes = 0;
    let bestStreak = 0;
    for (const entry of Object.values(stats)) {
      sessionVotes += entry.votes;
      if (entry.bestStreak > bestStreak) bestStreak = entry.bestStreak;
    }
    return { activeArenas, sessionVotes, bestStreak };
  }, [hydratedById, stats]);

  return (
    <div className={styles.hub}>
      <header className={styles.hubHeader}>
        <div className={styles.hubHeadingGroup}>
          <span className={styles.eyebrow}>Focused Gauntlets</span>
          <h1 className={styles.hubTitle}>Sector &amp; Tier Arenas</h1>
          <p className={styles.hubSubtitle}>
            Pick a scoped pool and run a king-of-the-hill gauntlet. Every matchup stays strictly inside the arena while counting toward the global prestige index.
          </p>
        </div>
        <div className={styles.hubStats}>
          <div className={styles.hubStat}>
            <span className={styles.hubStatNum}>
              {state.loaded ? summary.activeArenas : '—'}
            </span>
            <span className={styles.hubStatLabel}>active arenas</span>
          </div>
          <div className={styles.hubStat}>
            <span className={styles.hubStatNum}>{summary.sessionVotes}</span>
            <span className={styles.hubStatLabel}>arena votes</span>
          </div>
          {summary.bestStreak > 0 && (
            <div className={styles.hubStat}>
              <span className={`${styles.hubStatNum} ${styles.hubStatStreak}`}>
                ♛ {summary.bestStreak}
              </span>
              <span className={styles.hubStatLabel}>best streak</span>
            </div>
          )}
        </div>
      </header>

      <div className={styles.hubToolbar}>
        <div className={styles.filterTabs} role="tablist" aria-label="Arena mode filter">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'featured'}
            className={`${styles.filterTab} ${filter === 'featured' ? styles.filterTabActive : ''}`}
            onClick={() => setFilter('featured')}
          >
            <span>Featured</span>
            <span className={styles.filterTabCount}>{featuredModes.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'sectors'}
            className={`${styles.filterTab} ${filter === 'sectors' ? styles.filterTabActive : ''}`}
            onClick={() => setFilter('sectors')}
          >
            <span>All Sectors</span>
            <span className={styles.filterTabCount}>{sectorModes.length}</span>
          </button>
        </div>

        <Link href="/" className={styles.globalLink}>
          Open global gauntlet →
        </Link>
      </div>

      {!state.loaded ? (
        <HubSkeletonGrid />
      ) : (
        <div className={styles.hubGrid} data-testid="arena-hub-grid">
          {visibleItems.map(({ mode, pool }) => {
            const sparse = pool.length < 2;
            const preview = pool.slice(0, 3);
            const overflow = Math.max(0, pool.length - preview.length);
            const modeStats = getArenaModeStats(stats, mode.id);

            return (
              <Link
                key={mode.id}
                href={`/arena/${mode.id}`}
                className={`${styles.modeCard} ${sparse ? styles.modeCardSparse : ''}`}
                data-arena-mode={mode.id}
              >
                <div className={styles.modeCardTop}>
                  <span
                    className={styles.modeBadge}
                    style={{ background: mode.accentTint, color: mode.accentFg }}
                  >
                    {mode.category === 'featured' ? 'Curated' : mode.shortTitle}
                  </span>
                  <span className={`${styles.modeCount} ${sparse ? styles.modeCountSparse : ''}`}>
                    {pool.length} {pool.length === 1 ? 'company' : 'companies'}
                  </span>
                </div>

                <h2 className={styles.modeCardTitle}>{mode.title}</h2>
                <p className={styles.modeCardPrompt}>{mode.prompt}</p>

                <div className={styles.previewRow}>
                  <div className={styles.previewLogos}>
                    {preview.length > 0 ? (
                      <>
                        {preview.map(co => (
                          <span key={co.id} title={co.name}>
                            <Logo company={co} size={30} />
                          </span>
                        ))}
                        {overflow > 0 && (
                          <span className={styles.previewOverflow}>+{overflow}</span>
                        )}
                      </>
                    ) : (
                      <span className={styles.previewEmpty}>Pool building</span>
                    )}
                  </div>
                  <span className={styles.enterCue}>
                    {sparse ? 'View →' : 'Enter →'}
                  </span>
                </div>

                <div className={styles.modeCardFoot}>
                  {modeStats.votes > 0 ? (
                    <span className={styles.sessionChip}>
                      <span>
                        {modeStats.votes} {modeStats.votes === 1 ? 'vote' : 'votes'}
                      </span>
                      {modeStats.bestStreak > 0 && (
                        <>
                          <span>·</span>
                          <span className={styles.sessionStreak}>♛ {modeStats.bestStreak} best</span>
                        </>
                      )}
                    </span>
                  ) : (
                    <span className={`${styles.sessionChip} ${styles.sessionChipMuted}`}>
                      0 votes · Fresh run
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
