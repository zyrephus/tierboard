'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useShell } from '@/components/Shell';
import { Logo } from '@/components/Logo';
import { TierEmblem } from '@/components/TierEmblem';
import { tierFor } from '@/lib/tier';
import {
  MACRO_REGIONS,
  aggregateHubs,
  filterHubs,
  sortHubs,
  type HubRegionFilter,
  type HubSortBy,
  type HubSummary,
  type OfficeRow,
} from '@/lib/hubs';
import type { MacroRegion } from '@/lib/types';
import styles from './hubs.module.css';

const PAGE_SIZE = 1000;
const REGION_FILTERS: readonly HubRegionFilter[] = ['All', ...MACRO_REGIONS];

function regionBadgeClass(region: MacroRegion): string {
  switch (region) {
    case 'North America':
      return styles.regionNA;
    case 'Europe':
      return styles.regionEU;
    case 'Asia-Pacific':
      return styles.regionAPAC;
    default:
      return styles.regionOther;
  }
}

function formatAura(value: number | null): string {
  return value == null ? '—' : Math.round(value).toLocaleString();
}

function HubsSkeleton() {
  return (
    <div className={styles.grid} aria-hidden="true">
      {Array.from({ length: 9 }).map((_, idx) => (
        <div className={styles.skeletonCard} key={idx}>
          <div className={styles.cardTop}>
            <div className={styles.cardTitleGroup} style={{ flex: 1, gap: 6 }}>
              <div className={styles.skeletonLine} style={{ width: '58%', height: 18 }} />
              <div className={styles.skeletonLine} style={{ width: '36%', height: 12 }} />
            </div>
            <div className={styles.skeletonLine} style={{ width: 74, height: 20 }} />
          </div>
          <div className={styles.cardStats}>
            <div className={styles.statCell}>
              <div className={styles.skeletonLine} style={{ width: 34, height: 16 }} />
              <div className={styles.skeletonLine} style={{ width: 54, height: 10 }} />
            </div>
            <div className={styles.statCell}>
              <div className={styles.skeletonLine} style={{ width: 26, height: 16 }} />
              <div className={styles.skeletonLine} style={{ width: 28, height: 10 }} />
            </div>
            <div className={styles.statCell}>
              <div className={styles.skeletonLine} style={{ width: 42, height: 16 }} />
              <div className={styles.skeletonLine} style={{ width: 48, height: 10 }} />
            </div>
          </div>
          <div className={styles.logoRow}>
            {[0, 1, 2, 3].map(n => (
              <div key={n} className={styles.skeletonLine} style={{ width: 26, height: 26, borderRadius: 5 }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function HubsScreen() {
  const { state } = useShell();
  const [offices, setOffices] = useState<OfficeRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [region, setRegion] = useState<HubRegionFilter>('All');
  const [query, setQuery] = useState('');
  const [hqOnly, setHqOnly] = useState(false);
  const [sortBy, setSortBy] = useState<HubSortBy>('companies');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const detailRef = useRef<HTMLElement | null>(null);

  // Fetch ALL rows from company_offices via paginated .range(from, from + 999)
  // so Supabase's 1,000-row cap never truncates Europe / Asia-Pacific hubs.
  useEffect(() => {
    let cancelled = false;

    async function fetchAllOffices() {
      const collected: OfficeRow[] = [];
      let from = 0;

      while (true) {
        const { data, error } = await supabase
          .from('company_offices')
          .select('company_id, city, region, macro_region, country, lat, lng, is_hq')
          .order('company_id', { ascending: true })
          .order('city', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (cancelled) return;
        if (error) {
          console.error('load company_offices failed', error);
          setLoadError('Unable to load office locations right now.');
          setOffices([]);
          return;
        }

        const batch = (data ?? []) as OfficeRow[];
        collected.push(...batch);

        if (batch.length < PAGE_SIZE) {
          break;
        }
        from += PAGE_SIZE;
      }

      if (!cancelled) {
        setLoadError(null);
        setOffices(collected);
      }
    }

    void fetchAllOffices();
    return () => {
      cancelled = true;
    };
  }, []);

  const allHubs = useMemo<HubSummary[]>(() => {
    if (!state.loaded || offices == null) return [];
    return aggregateHubs(offices, state.companies);
  }, [state.loaded, state.companies, offices]);

  const visibleHubs = useMemo<HubSummary[]>(() => {
    const filtered = filterHubs(allHubs, { region, query, hqOnly });
    return sortHubs(filtered, sortBy);
  }, [allHubs, region, query, hqOnly, sortBy]);

  const selectedHub = useMemo<HubSummary | null>(() => {
    if (!selectedKey) return null;
    return visibleHubs.find(h => h.key === selectedKey) ?? allHubs.find(h => h.key === selectedKey) ?? null;
  }, [selectedKey, visibleHubs, allHubs]);

  const kpiStats = useMemo(() => {
    const totalCities = allHubs.length;
    const totalOffices = allHubs.reduce((sum, h) => sum + h.totalCompanies, 0);
    const regionsPresent = new Set(allHubs.map(h => h.macroRegion)).size;
    return { totalCities, totalOffices, regionsPresent };
  }, [allHubs]);

  const loading = !state.loaded || offices == null;

  const handleSelectHub = (hub: HubSummary) => {
    setSelectedKey(prev => (prev === hub.key ? null : hub.key));
    if (typeof window !== 'undefined' && window.innerWidth <= 1024) {
      requestAnimationFrame(() => {
        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  const resetFilters = () => {
    setRegion('All');
    setQuery('');
    setHqOnly(false);
    setSortBy('companies');
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <span className={styles.eyebrow}>Global Footprint</span>
          <h1 className={styles.title}>Global Tech Hubs</h1>
          <p className={styles.subtitle}>
            Explore where top tech companies headquarter and hire worldwide, ranked by community Aura.
          </p>
        </div>

        <div className={styles.kpis} aria-live="polite">
          {loading ? (
            <span>Loading global hubs…</span>
          ) : (
            <>
              <span>
                <span className={styles.kpiStrong}>{kpiStats.totalCities.toLocaleString()}</span>{' '}
                {kpiStats.totalCities === 1 ? 'city' : 'cities'}
              </span>
              <span className={styles.kpiDot}>·</span>
              <span>
                <span className={styles.kpiStrong}>{kpiStats.totalOffices.toLocaleString()}</span>{' '}
                {kpiStats.totalOffices === 1 ? 'office' : 'offices'}
              </span>
              <span className={styles.kpiDot}>·</span>
              <span>
                <span className={styles.kpiStrong}>{kpiStats.regionsPresent}</span>{' '}
                {kpiStats.regionsPresent === 1 ? 'region' : 'regions'}
              </span>
            </>
          )}
        </div>
      </header>

      <section className={styles.controls} aria-label="Hub filters">
        <div className={styles.regionPills} role="group" aria-label="Filter by macro region">
          {REGION_FILTERS.map(r => (
            <button
              key={r}
              type="button"
              className={`${styles.pill} ${region === r ? styles.pillActive : ''}`}
              aria-pressed={region === r}
              onClick={() => setRegion(r)}
            >
              {r}
            </button>
          ))}
        </div>

        <div className={styles.toolsRight}>
          <div className={styles.searchWrap}>
            <span className={styles.searchIcon} aria-hidden="true">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                <circle cx="7" cy="7" r="5.2" stroke="currentColor" strokeWidth="1.5" />
                <path d="M11 11L14.2 14.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </span>
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filter city or country…"
              aria-label="Search cities or countries"
              className={styles.searchInput}
            />
            {query && (
              <button
                type="button"
                className={styles.searchClear}
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                ×
              </button>
            )}
          </div>

          <button
            type="button"
            className={`${styles.hqToggle} ${hqOnly ? styles.hqToggleActive : ''}`}
            aria-pressed={hqOnly}
            onClick={() => setHqOnly(prev => !prev)}
          >
            <span className={styles.hqDot} aria-hidden="true" />
            HQ only
          </button>

          <label className={styles.sortWrap}>
            <span className={styles.sortLabel}>Sort</span>
            <select
              aria-label="Sort hubs"
              value={sortBy}
              onChange={e => setSortBy(e.target.value as HubSortBy)}
              className={styles.sortSelect}
            >
              <option value="companies">Most companies</option>
              <option value="hqs">Most HQs</option>
              <option value="avgAura">Highest avg Aura</option>
            </select>
          </label>
        </div>
      </section>

      {loading ? (
        <HubsSkeleton />
      ) : loadError ? (
        <div className={styles.emptyState} role="alert">
          <p className={styles.emptyTitle}>Could not load tech hubs</p>
          <p className={styles.emptyText}>{loadError}</p>
        </div>
      ) : visibleHubs.length === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>No hubs match your filters</p>
          <p className={styles.emptyText}>Try widening the region, clearing the search, or turning off HQ only.</p>
          <button type="button" className={styles.resetBtn} onClick={resetFilters}>
            Reset filters
          </button>
        </div>
      ) : (
        <div className={`${styles.workspace} ${selectedHub ? styles.workspaceWithDetail : ''}`}>
          <div className={styles.grid} data-testid="hubs-grid">
            {visibleHubs.map(hub => {
              const isSelected = selectedHub?.key === hub.key;
              const overflowCount = Math.max(0, hub.totalCompanies - hub.topCompanies.length);

              return (
                <button
                  key={hub.key}
                  type="button"
                  className={`${styles.card} ${isSelected ? styles.cardSelected : ''}`}
                  aria-pressed={isSelected}
                  data-testid="hub-card"
                  onClick={() => handleSelectHub(hub)}
                >
                  <div className={styles.cardTop}>
                    <div className={styles.cardTitleGroup}>
                      <span className={styles.cardCity}>{hub.city}</span>
                      <span className={styles.cardCountry}>{hub.country || 'Global'}</span>
                    </div>
                    <span className={`${styles.regionBadge} ${regionBadgeClass(hub.macroRegion)}`}>
                      {hub.macroRegion}
                    </span>
                  </div>

                  <div className={styles.cardStats}>
                    <div className={styles.statCell}>
                      <span className={styles.statVal}>{hub.totalCompanies.toLocaleString()}</span>
                      <span className={styles.statLabel}>
                        {hub.totalCompanies === 1 ? 'company' : 'companies'}
                      </span>
                    </div>
                    <div className={styles.statCell}>
                      <span className={styles.statVal}>{hub.hqCount.toLocaleString()}</span>
                      <span className={styles.statLabel}>{hub.hqCount === 1 ? 'HQ' : 'HQs'}</span>
                    </div>
                    <div className={styles.statCell}>
                      <span className={styles.statVal}>{formatAura(hub.avgAura)}</span>
                      <span className={styles.statLabel}>avg Aura</span>
                    </div>
                  </div>

                  <div className={styles.cardFooter}>
                    <div className={styles.logoRow}>
                      {hub.topCompanies.map(company => (
                        <Logo key={company.id} company={company} size={26} />
                      ))}
                      {overflowCount > 0 && (
                        <span className={styles.logoMore}>+{overflowCount}</span>
                      )}
                    </div>
                    <span className={styles.cardChevron} aria-hidden="true">
                      {isSelected ? 'Viewing' : 'Inspect →'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedHub && (
            <aside
              ref={detailRef}
              className={styles.detailPanel}
              aria-label={`${selectedHub.city} companies`}
              data-testid="hub-detail-panel"
            >
              <div className={styles.detailHead}>
                <div className={styles.detailHeadRow}>
                  <div className={styles.detailTitleGroup}>
                    <h2 className={styles.detailCity}>{selectedHub.city}</h2>
                    <div className={styles.detailMeta}>
                      <span>{selectedHub.country || 'Global'}</span>
                      <span className={`${styles.regionBadge} ${regionBadgeClass(selectedHub.macroRegion)}`}>
                        {selectedHub.macroRegion}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.detailClose}
                    aria-label="Close hub details"
                    onClick={() => setSelectedKey(null)}
                  >
                    ×
                  </button>
                </div>

                <div className={styles.detailKpis}>
                  <div className={styles.statCell}>
                    <span className={styles.statVal}>{selectedHub.totalCompanies.toLocaleString()}</span>
                    <span className={styles.statLabel}>
                      {selectedHub.totalCompanies === 1 ? 'company' : 'companies'}
                    </span>
                  </div>
                  <div className={styles.statCell}>
                    <span className={styles.statVal}>{selectedHub.hqCount.toLocaleString()}</span>
                    <span className={styles.statLabel}>
                      {selectedHub.hqCount === 1 ? 'HQ' : 'HQs'}
                    </span>
                  </div>
                  <div className={styles.statCell}>
                    <span className={styles.statVal}>{formatAura(selectedHub.avgAura)}</span>
                    <span className={styles.statLabel}>avg Aura</span>
                  </div>
                </div>
              </div>

              <div className={styles.detailList}>
                {selectedHub.entries.map(({ company, isHq }) => {
                  const ranked = company.games > 0 && company.rank != null;
                  return (
                    <Link
                      key={company.id}
                      href={`/company/${company.id}`}
                      className={styles.companyRow}
                      data-testid="hub-company-row"
                    >
                      <span className={styles.tierSlot}>
                        {ranked ? (
                          <TierEmblem tier={tierFor(company.rank!)} size={22} />
                        ) : (
                          <span className={styles.unrankedDash} aria-label="Unranked">—</span>
                        )}
                      </span>
                      <Logo company={company} size={28} />
                      <div className={styles.companyInfo}>
                        <div className={styles.companyNameRow}>
                          <span className={styles.companyName}>{company.name}</span>
                          {isHq && <span className={styles.hqBadge}>HQ</span>}
                        </div>
                        {(company.stage || company.workPolicy) && (
                          <div className={styles.companyTags}>
                            {company.stage && <span className={styles.stagePill}>{company.stage}</span>}
                            {company.workPolicy && (
                              <span className={styles.policyTag}>{company.workPolicy}</span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className={styles.companyAura}>
                        <span className={styles.auraNum}>
                          {company.games > 0 ? Math.round(company.elo).toLocaleString() : '—'}
                        </span>
                        <span className={styles.auraLabel}>Aura</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
