'use client';

import { useState, useMemo, useEffect, Fragment } from 'react';
import Link from 'next/link';
import { LeaderboardRow } from './LeaderboardRow';
import { SuggestModal } from './SuggestModal';
import { SectorDropdown } from './SectorDropdown';
import { MoversStrip } from './MoversStrip';
import { effectiveElo } from '@/lib/store';
import { useCountUp } from '@/lib/useCountUp';
import { useShell } from '@/components/Shell';
import { useSectors } from '@/lib/sectors-context';
import type { StoreState, CohortId, CompanyStage, WorkPolicy } from '@/lib/types';
import type { RowData } from './types';
import styles from './leaderboard-extras.module.css';

interface LeaderboardProps {
  state: StoreState;
  cohort: CohortId;
}

type SortKey = 'elo' | 'name' | 'trend' | 'sector' | 'stage' | 'hq';
type SortDir = 'asc' | 'desc';

// Votes owed before the board past FREE_ROWS is legible.
const VOTES_REQUIRED = 3;
const FREE_ROWS = 10;

const STAGE_OPTIONS: readonly CompanyStage[] = ['Public', 'Late', 'Growth', 'Early', 'Private', 'Subsidiary'];
const WORK_POLICY_OPTIONS: readonly WorkPolicy[] = ['Remote', 'Hybrid', 'In-Office'];

function SkeletonRow({ gridCols }: { gridCols: string }) {
  return (
    <div className="lb-row" style={{ gridTemplateColumns: gridCols }} aria-hidden="true">
      <div className="cell cell-rank">
        <div className="skeleton" style={{ width: 18, height: 14 }} />
        <div className="skeleton" style={{ width: 20, height: 20, borderRadius: 4 }} />
      </div>
      <div className="cell cell-company">
        <div className="skeleton" style={{ width: 28, height: 28, borderRadius: 6 }} />
        <div className="row-info" style={{ flex: 1 }}>
          <div className="skeleton" style={{ width: '55%', height: 13, marginBottom: 4 }} />
          <div className="skeleton" style={{ width: '80%', height: 11 }} />
        </div>
      </div>
      <div className="cell cell-sector"><div className="skeleton" style={{ width: 70, height: 18 }} /></div>
      <div className="cell cell-stage"><div className="skeleton" style={{ width: 56, height: 18, borderRadius: 4 }} /></div>
      <div className="cell cell-hq"><div className="skeleton" style={{ width: 84, height: 12 }} /></div>
      <div className="cell cell-elo"><div className="skeleton" style={{ width: 40, height: 13, marginLeft: 'auto' }} /></div>
      <div className="cell cell-trend"><div className="skeleton" style={{ width: 30, height: 13, marginLeft: 'auto' }} /></div>
    </div>
  );
}

export function Leaderboard({ state, cohort }: LeaderboardProps) {
  const activeSectors = useSectors();
  // Play the row reveal animation only on the first ever load — not when the
  // user navigates back to the leaderboard. `animate` is captured at mount so
  // marking revealed doesn't abort an in-flight animation.
  const { leaderboardRevealed, markLeaderboardRevealed } = useShell();
  const [animate] = useState(!leaderboardRevealed);
  useEffect(() => {
    if (!leaderboardRevealed) markLeaderboardRevealed();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [sortBy, setSortBy] = useState<SortKey>('elo');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [query, setQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState<CompanyStage | null>(null);
  const [workPolicyFilter, setWorkPolicyFilter] = useState<WorkPolicy | null>(null);
  const [modal, setModal] = useState<'missing_company' | 'tag_edit' | null>(null);
  const locked = state.loaded && state.userVotes < VOTES_REQUIRED;
  const animatedTotalVotes = useCountUp(state.totalVotes, 700, { onceKey: 'tierboard:totalVotesSeen' });

  const allCompanies = useMemo(() => Object.values(state.companies), [state.companies]);
  const hasActiveFilters = Boolean(query.trim() || sectorFilter !== 'all' || stageFilter || workPolicyFilter);

  const resetFilters = () => {
    setQuery('');
    setSectorFilter('all');
    setStageFilter(null);
    setWorkPolicyFilter(null);
  };

  const rows = useMemo<RowData[]>(() => {
    let arr: RowData[] = Object.values(state.companies).map(c => ({
      ...c,
      effElo: effectiveElo(c, cohort),
      displayRank: 0,
    }));
    // Assign Aura-based rank before any filtering so it always reflects true placement.
    // Stable tie-break by id.
    arr.sort((a, b) => {
      if (b.effElo !== a.effElo) return b.effElo - a.effElo;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    arr.forEach((c, i) => { c.displayRank = i + 1; });
    const trimmedQuery = query.trim().toLowerCase();
    if (trimmedQuery) {
      arr = arr.filter(
        c => c.name.toLowerCase().includes(trimmedQuery) || c.tagline.toLowerCase().includes(trimmedQuery),
      );
    }
    if (sectorFilter !== 'all') {
      arr = arr.filter(c => c.sectors.includes(sectorFilter));
    }
    if (stageFilter) {
      arr = arr.filter(c => c.stage === stageFilter);
    }
    if (workPolicyFilter) {
      arr = arr.filter(c => c.workPolicy === workPolicyFilter);
    }
    arr.sort((a, b) => {
      let av: string | number, bv: string | number;
      switch (sortBy) {
        case 'name':   av = a.name;            bv = b.name;            break;
        case 'trend':  av = a.delta24h || 0;   bv = b.delta24h || 0;   break;
        case 'sector': av = a.sectors[0] ?? ''; bv = b.sectors[0] ?? ''; break;
        case 'stage': {
          const sa = a.stage ?? '';
          const sb = b.stage ?? '';
          if (!sa && sb) return 1;
          if (sa && !sb) return -1;
          av = sa;
          bv = sb;
          break;
        }
        case 'hq': {
          const ha = a.hqCity ?? '';
          const hb = b.hqCity ?? '';
          if (!ha && hb) return 1;
          if (ha && !hb) return -1;
          av = ha;
          bv = hb;
          break;
        }
        case 'elo':
        default: {
          av = a.effElo;
          bv = b.effElo;
          break;
        }
      }
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      // stable tie-break by id
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    return arr;
  }, [state.companies, sortBy, sortDir, query, sectorFilter, stageFilter, workPolicyFilter, cohort]);

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortBy(key); setSortDir(key === 'name' || key === 'sector' || key === 'stage' || key === 'hq' ? 'asc' : 'desc'); }
  };

  const gridCols = '84px 1fr 156px 108px 196px 88px 84px';

  function SortHead({ id, label, align = 'left' }: { id: SortKey; label: string; align?: 'left' | 'right' }) {
    return (
      <button
        className={`th ${sortBy === id ? 'active' : ''}`}
        onClick={() => toggleSort(id)}
        disabled={locked}
        style={{ textAlign: align, justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}
      >
        <span>{label}</span>
        <span className="th-arrow">{sortBy === id ? (sortDir === 'asc' ? '↑' : '↓') : ''}</span>
      </button>
    );
  }

  return (
    <>
    {modal && <SuggestModal mode={modal} onClose={() => setModal(null)} />}
    <div className="leaderboard">
      <div className="lb-toolbar">
        <div className="lb-search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.5" y2="16.5" />
          </svg>
          <input
            type="text"
            placeholder={locked
              ? `Vote ${VOTES_REQUIRED} times to search`
              : `Filter ${Object.keys(state.companies).length} companies…`}
            value={query}
            onChange={e => setQuery(e.target.value)}
            disabled={locked}
          />
          {query && !locked && <button className="clear-btn" onClick={() => setQuery('')}>×</button>}
        </div>
        <SectorDropdown
          sectors={activeSectors}
          value={sectorFilter}
          onChange={setSectorFilter}
          disabled={locked}
        />
        <div className="lb-contribute">
          <button className="lb-suggest-btn" onClick={() => setModal('missing_company')}>
            + Missing a company?
          </button>
          <button className="lb-suggest-btn" onClick={() => setModal('tag_edit')}>
            Wrong sector tags?
          </button>
        </div>
      </div>

      <div className={styles.filterBar} role="region" aria-label="Quick filters" data-testid="board-quick-filters">
        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Stage</span>
          <div className={styles.filterChips}>
            {STAGE_OPTIONS.map(stage => {
              const active = stageFilter === stage;
              return (
                <button
                  key={stage}
                  type="button"
                  className={`${styles.filterChip} ${active ? styles.filterChipActive : ''}`}
                  aria-pressed={active}
                  disabled={locked}
                  onClick={() => setStageFilter(prev => (prev === stage ? null : stage))}
                >
                  {stage}
                </button>
              );
            })}
          </div>
        </div>

        <span className={styles.filterDivider} aria-hidden="true" />

        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Work Policy</span>
          <div className={styles.filterChips}>
            {WORK_POLICY_OPTIONS.map(policy => {
              const active = workPolicyFilter === policy;
              return (
                <button
                  key={policy}
                  type="button"
                  className={`${styles.filterChip} ${active ? styles.filterChipActive : ''}`}
                  aria-pressed={active}
                  disabled={locked}
                  onClick={() => setWorkPolicyFilter(prev => (prev === policy ? null : policy))}
                >
                  {policy}
                </button>
              );
            })}
          </div>
        </div>

        {!locked && hasActiveFilters && (
          <button
            type="button"
            className={styles.resetBtn}
            onClick={resetFilters}
          >
            Reset filters
          </button>
        )}
      </div>

      <div className="lb-results-count">
        {state.loaded ? (
          <>
            {hasActiveFilters && (
              <span>Showing <strong>{rows.length}</strong> of <strong>{allCompanies.length}</strong></span>
            )}
            <span className="dot">·</span>
            <span><strong>{Math.round(animatedTotalVotes).toLocaleString()}</strong> total votes</span>
            <span className="dot">·</span>
            <span>Rankings update hourly</span>
          </>
        ) : (
          <span className="skeleton" style={{ width: 220, height: 12 }} />
        )}
      </div>

      {state.loaded && !locked && <MoversStrip companies={allCompanies} />}

      <div className="lb-table">
        <div className="lb-thead" style={{ gridTemplateColumns: gridCols }}>
          <SortHead id="elo" label="#" />
          <SortHead id="name" label="Company" />
          <SortHead id="sector" label="Sector" />
          <SortHead id="stage" label="Stage" />
          <SortHead id="hq" label="HQ" />
          <SortHead id="elo" label="Aura" align="right" />
          <SortHead id="trend" label="24h" align="right" />
        </div>
        <div className={`lb-tbody ${state.loaded && animate ? 'fade-in' : ''}`}>
          {!state.loaded
            ? Array.from({ length: 15 }).map((_, i) => (
                <SkeletonRow key={i} gridCols={gridCols} />
              ))
            : rows.map((c, i) => (
                <Fragment key={c.id}>
                  {locked && i === FREE_ROWS && (
                    <>
                      <div className="lb-gate-fade" aria-hidden="true" />
                      <div className="lb-gate">
                        <div className="lb-gate-card">
                          <p>Vote {VOTES_REQUIRED} times to see the full board.</p>
                          <Link href="/" className="lb-gate-btn">Start voting</Link>
                          <span>{state.userVotes} of {VOTES_REQUIRED} votes</span>
                        </div>
                      </div>
                    </>
                  )}
                  <LeaderboardRow
                    c={c}
                    showTrend={true}
                    gridCols={gridCols}
                    locked={locked && c.displayRank > FREE_ROWS}
                  />
                </Fragment>
              ))}
          {state.loaded && rows.length === 0 && <div className="lb-empty">No companies match.</div>}
        </div>
      </div>
    </div>
    </>
  );
}
