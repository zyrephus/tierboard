'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useShell } from '@/components/Shell';
import { useSectors } from '@/lib/sectors-context';
import { TierEmblem } from '@/components/TierEmblem';
import { Logo } from '@/components/Logo';
import { tierFor } from '@/lib/tier';
import {
  ALL_EXPORT_COLUMNS,
  DEFAULT_EXPORT_COLUMNS,
  DEFAULT_SORT_BY,
  DEFAULT_SORT_DIR,
  EXPORT_COLUMNS,
  EXPORT_STAGES,
  EXPORT_TIERS,
  EXPORT_WORK_POLICIES,
  MINIMAL_EXPORT_COLUMNS,
  decodeExportParams,
  encodeExportParams,
  estimateBytes,
  filterAndSortRows,
  formatBytes,
  resolveExportColumns,
  toCsv,
  toJson,
  toMarkdownTable,
  toNdjson,
  toTsv,
} from '@/lib/datasetExport';
import type {
  ExportColumnDef,
  ExportColumnId,
  ExportRow,
  ExportTier,
  ExportUrlState,
} from '@/lib/datasetExport';
import type { CompanyStage, WorkPolicy } from '@/lib/types';
import styles from './export.module.css';

const PREVIEW_LIMIT = 50;
const COPY_FEEDBACK_MS = 1800;

type CopyKey = 'markdown' | 'tsv' | 'permalink';

function toggleInList<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter(x => x !== item) : [...list, item];
}

function sameColOrder(a: readonly ExportColumnId[], b: readonly ExportColumnId[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function copyTextVerified(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback below.
    }
  }

  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);

  let ok = false;
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildFilename(ext: 'csv' | 'json' | 'ndjson'): string {
  const d = new Date();
  const stamp = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
  return `tierboard-export-${stamp}.${ext}`;
}

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function ExportStudioScreen() {
  const { state } = useShell();
  const sectors = useSectors();
  const searchParams = useSearchParams();

  const [studio, setStudio] = useState<ExportUrlState>(() =>
    decodeExportParams(searchParams.toString()),
  );
  const [copiedKey, setCopiedKey] = useState<CopyKey | null>(null);
  const copyTimersRef = useRef<Partial<Record<CopyKey, ReturnType<typeof setTimeout>>>>({});

  // Clean up any active copy feedback timers on unmount.
  useEffect(() => {
    const timers = copyTimersRef.current;
    return () => {
      for (const key of Object.keys(timers) as CopyKey[]) {
        const timer = timers[key];
        if (timer) clearTimeout(timer);
      }
    };
  }, []);

  // Keep browser URL synchronized with current filters, columns, and sort.
  const encodedParams = useMemo(() => encodeExportParams(studio), [studio]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nextSearch = encodedParams ? `?${encodedParams}` : '';
    if (window.location.search !== nextSearch) {
      const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', nextUrl);
    }
  }, [encodedParams]);

  // Restore state if user navigates back/forward across history entries.
  useEffect(() => {
    const onPopState = () => {
      setStudio(decodeExportParams(window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const sortedSectors = useMemo(
    () =>
      [...sectors].sort((a, b) =>
        a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }),
      ),
    [sectors],
  );

  const sectorLabelMap = useMemo(
    () => new Map(sectors.map(s => [s.id, s.label])),
    [sectors],
  );

  const totalCompanies = Object.keys(state.companies).length;

  const activeColumns = useMemo<ExportColumnDef[]>(
    () => resolveExportColumns(studio.cols),
    [studio.cols],
  );

  const rows = useMemo<ExportRow[]>(
    () =>
      filterAndSortRows(state.companies, {
        tiers: studio.tiers,
        sectors: studio.sectors,
        stages: studio.stages,
        workPolicies: studio.workPolicies,
        minGames: studio.minGames,
        query: studio.query,
        sortBy: studio.sortBy,
        sortDir: studio.sortDir,
        tierForFn: tierFor,
      }),
    [state.companies, studio],
  );

  const previewRows = useMemo(() => rows.slice(0, PREVIEW_LIMIT), [rows]);

  const csvPayload = useMemo(
    () => toCsv(rows, studio.cols),
    [rows, studio.cols],
  );

  const csvSizeLabel = useMemo(
    () => formatBytes(estimateBytes(csvPayload)),
    [csvPayload],
  );

  const hasActiveFilters =
    studio.tiers.length > 0 ||
    studio.sectors.length > 0 ||
    studio.stages.length > 0 ||
    studio.workPolicies.length > 0 ||
    studio.minGames > 0 ||
    studio.query.trim().length > 0;

  const activePreset = useMemo<'default' | 'minimal' | 'all' | null>(() => {
    if (sameColOrder(studio.cols, DEFAULT_EXPORT_COLUMNS)) return 'default';
    if (sameColOrder(studio.cols, MINIMAL_EXPORT_COLUMNS)) return 'minimal';
    if (sameColOrder(studio.cols, ALL_EXPORT_COLUMNS)) return 'all';
    return null;
  }, [studio.cols]);

  const activeSortCol = useMemo(
    () => EXPORT_COLUMNS.find(c => c.id === studio.sortBy) ?? EXPORT_COLUMNS[4],
    [studio.sortBy],
  );

  const markCopied = useCallback((key: CopyKey) => {
    const existing = copyTimersRef.current[key];
    if (existing) clearTimeout(existing);
    setCopiedKey(key);
    copyTimersRef.current[key] = setTimeout(() => {
      setCopiedKey(curr => (curr === key ? null : curr));
      delete copyTimersRef.current[key];
    }, COPY_FEEDBACK_MS);
  }, []);

  const handleCopy = useCallback(
    async (key: CopyKey, text: string) => {
      const ok = await copyTextVerified(text);
      if (ok) markCopied(key);
    },
    [markCopied],
  );

  const handleCopyMarkdown = useCallback(() => {
    void handleCopy('markdown', toMarkdownTable(rows, studio.cols));
  }, [handleCopy, rows, studio.cols]);

  const handleCopyTsv = useCallback(() => {
    void handleCopy('tsv', toTsv(rows, studio.cols));
  }, [handleCopy, rows, studio.cols]);

  const handleCopyPermalink = useCallback(() => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}${window.location.pathname}${encodedParams ? `?${encodedParams}` : ''}`;
    void handleCopy('permalink', url);
  }, [encodedParams, handleCopy]);

  const handleDownloadCsv = useCallback(() => {
    triggerFileDownload(csvPayload, buildFilename('csv'), 'text/csv;charset=utf-8');
  }, [csvPayload]);

  const handleDownloadJson = useCallback(() => {
    triggerFileDownload(
      toJson(rows, studio.cols),
      buildFilename('json'),
      'application/json;charset=utf-8',
    );
  }, [rows, studio.cols]);

  const handleDownloadNdjson = useCallback(() => {
    triggerFileDownload(
      toNdjson(rows, studio.cols),
      buildFilename('ndjson'),
      'application/x-ndjson;charset=utf-8',
    );
  }, [rows, studio.cols]);

  const toggleTier = (tier: ExportTier) =>
    setStudio(prev => ({ ...prev, tiers: toggleInList(prev.tiers, tier) }));

  const toggleSector = (sectorId: string) =>
    setStudio(prev => ({ ...prev, sectors: toggleInList(prev.sectors, sectorId) }));

  const toggleStage = (stage: CompanyStage) =>
    setStudio(prev => ({ ...prev, stages: toggleInList(prev.stages, stage) }));

  const togglePolicy = (policy: WorkPolicy) =>
    setStudio(prev => ({ ...prev, workPolicies: toggleInList(prev.workPolicies, policy) }));

  const toggleColumn = (colId: ExportColumnId) =>
    setStudio(prev => {
      if (prev.cols.includes(colId)) {
        // Keep at least one column selected so preview/export stay valid.
        if (prev.cols.length <= 1) return prev;
        return { ...prev, cols: prev.cols.filter(c => c !== colId) };
      }
      // Re-insert in canonical EXPORT_COLUMNS registry order.
      const nextSet = new Set([...prev.cols, colId]);
      const ordered = EXPORT_COLUMNS.filter(c => nextSet.has(c.id)).map(c => c.id);
      return { ...prev, cols: ordered };
    });

  const handleSort = (colId: ExportColumnId) =>
    setStudio(prev => {
      if (prev.sortBy === colId) {
        return { ...prev, sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc' };
      }
      const col = EXPORT_COLUMNS.find(c => c.id === colId);
      const defaultDir =
        colId === 'rank' || colId === 'tier' || col?.align === 'left' ? 'asc' : 'desc';
      return { ...prev, sortBy: colId, sortDir: defaultDir };
    });

  const resetFilters = () =>
    setStudio(prev => ({
      ...prev,
      tiers: [],
      sectors: [],
      stages: [],
      workPolicies: [],
      minGames: 0,
      query: '',
      sortBy: DEFAULT_SORT_BY,
      sortDir: DEFAULT_SORT_DIR,
    }));

  const renderCell = (row: ExportRow, col: ExportColumnDef) => {
    switch (col.id) {
      case 'rank':
        return row.rank != null ? row.rank : <span className={styles.tdNull}>—</span>;
      case 'tier':
        return row.tier ? (
          <TierEmblem tier={row.tier} size={20} />
        ) : (
          <span className={styles.tdNull}>—</span>
        );
      case 'name':
        return (
          <Link href={`/company/${row.id}`} className={styles.companyCell}>
            <Logo
              company={{ id: row.id, name: row.name, logoUrl: row.logoUrl }}
              size={20}
            />
            <span className={styles.companyName}>{row.name}</span>
          </Link>
        );
      case 'elo':
        return Math.round(row.elo).toLocaleString('en-US');
      case 'se':
        return row.se != null ? `±${row.se.toFixed(1)}` : <span className={styles.tdNull}>—</span>;
      case 'delta24h': {
        const d = row.delta24h;
        if (d > 0) return <span className={styles.deltaUp}>+{d}</span>;
        if (d < 0) return <span className={styles.deltaDown}>{d}</span>;
        return <span className={styles.deltaFlat}>0</span>;
      }
      case 'games':
      case 'wins':
      case 'losses':
        return row[col.id].toLocaleString('en-US');
      case 'winPct':
        return row.winPct != null ? (
          `${row.winPct.toFixed(1)}%`
        ) : (
          <span className={styles.tdNull}>—</span>
        );
      case 'stage':
        return row.stage ? (
          <span className={styles.stageBadge}>{row.stage}</span>
        ) : (
          <span className={styles.tdNull}>—</span>
        );
      case 'employeeCount':
        return row.employeeCount != null ? (
          row.employeeCount.toLocaleString('en-US')
        ) : (
          <span className={styles.tdNull}>—</span>
        );
      case 'sectors': {
        if (row.sectors.length === 0) return <span className={styles.tdNull}>—</span>;
        const text = row.sectors.map(id => sectorLabelMap.get(id) ?? id).join(', ');
        return <span className={styles.sectorsText}>{text}</span>;
      }
      case 'website':
        return row.website ? (
          <a
            href={row.website}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.websiteLink}
          >
            {formatHost(row.website)}
          </a>
        ) : (
          <span className={styles.tdNull}>—</span>
        );
      default: {
        const raw = col.value(row);
        if (raw === null || raw === undefined || (Array.isArray(raw) && raw.length === 0)) {
          return <span className={styles.tdNull}>—</span>;
        }
        return Array.isArray(raw) ? raw.join(', ') : String(raw);
      }
    }
  };

  return (
    <div className={styles.studio} data-testid="export-studio">
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <span className={styles.eyebrow}>DATASET STUDIO / PERMALINKED EXPORT</span>
          <h1 className={styles.title}>Export TierBoard Data</h1>
          <p className={styles.subtitle}>
            Filter rankings, pick columns, and copy or download clean CSV, TSV, Markdown, JSON, and NDJSON snapshots.
          </p>
        </div>
        <div className={styles.headerRight}>
          <span className={styles.catalogMeta}>
            {state.loaded ? (
              <>
                <strong>{totalCompanies.toLocaleString('en-US')}</strong> indexed companies
              </>
            ) : (
              'Loading index…'
            )}
          </span>
          <Link href="/board" className={styles.backLink}>
            ← Board
          </Link>
        </div>
      </header>

      {/* Zone 1: Filter & Schema Bar */}
      <section className={styles.workbench} aria-label="Filters and column schema">
        <div className={styles.searchRow}>
          <div className={styles.searchBox}>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.5" y2="16.5" />
            </svg>
            <input
              type="text"
              className={styles.searchInput}
              aria-label="Search companies"
              placeholder="Search company, HQ, sector, valuation…"
              value={studio.query}
              onChange={e => setStudio(prev => ({ ...prev, query: e.target.value }))}
            />
            {studio.query && (
              <button
                type="button"
                className={styles.clearBtn}
                aria-label="Clear search"
                onClick={() => setStudio(prev => ({ ...prev, query: '' }))}
              >
                ×
              </button>
            )}
          </div>

          <label className={styles.minGamesGroup}>
            <span className={styles.minGamesLabel}>Min games</span>
            <input
              type="number"
              min={0}
              step={50}
              className={styles.minGamesInput}
              aria-label="Min games"
              placeholder="0"
              value={studio.minGames > 0 ? studio.minGames : ''}
              onChange={e => {
                const parsed = Number.parseInt(e.target.value, 10);
                setStudio(prev => ({
                  ...prev,
                  minGames: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
                }));
              }}
            />
          </label>

          <button
            type="button"
            className={styles.resetBtn}
            onClick={resetFilters}
            disabled={!hasActiveFilters}
          >
            Reset filters
          </button>
        </div>

        <div className={styles.facets}>
          <div className={styles.facetBand}>
            {/* Tiers */}
            <div className={styles.facetInline}>
              <span className={styles.facetLabel}>Tier</span>
              <div className={styles.chipGroup} role="group" aria-label="Filter by tier">
                {EXPORT_TIERS.map(tier => {
                  const active = studio.tiers.includes(tier);
                  return (
                    <button
                      key={tier}
                      type="button"
                      aria-label={`Tier ${tier}`}
                      aria-pressed={active}
                      className={`${styles.chip} ${styles.tierChip} ${active ? styles.chipActive : ''}`}
                      onClick={() => toggleTier(tier)}
                    >
                      {tier}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Stages */}
            <div className={styles.facetInline}>
              <span className={styles.facetLabel}>Stage</span>
              <div className={styles.chipGroup} role="group" aria-label="Filter by stage">
                {EXPORT_STAGES.map(stage => {
                  const active = studio.stages.includes(stage);
                  return (
                    <button
                      key={stage}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                      onClick={() => toggleStage(stage)}
                    >
                      {stage}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Work Policy */}
            <div className={styles.facetInline}>
              <span className={styles.facetLabel}>Policy</span>
              <div className={styles.chipGroup} role="group" aria-label="Filter by work policy">
                {EXPORT_WORK_POLICIES.map(policy => {
                  const active = studio.workPolicies.includes(policy);
                  return (
                    <button
                      key={policy}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                      onClick={() => togglePolicy(policy)}
                    >
                      {policy}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Sectors */}
          <div className={styles.facetRow}>
            <span className={styles.facetLabel}>Sector</span>
            <div className={styles.chipGroup} role="group" aria-label="Filter by sector">
              {sortedSectors.map(sector => {
                const active = studio.sectors.includes(sector.id);
                return (
                  <button
                    key={sector.id}
                    type="button"
                    data-sector-id={sector.id}
                    aria-pressed={active}
                    className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                    onClick={() => toggleSector(sector.id)}
                  >
                    <span
                      className={styles.sectorDot}
                      style={{ background: sector.fg }}
                      aria-hidden="true"
                    />
                    <span>{sector.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Schema / Column Picker */}
        <div className={styles.schemaSection}>
          <div className={styles.schemaHead}>
            <span className={styles.schemaTitle}>
              Columns · <strong>{studio.cols.length}</strong> / {EXPORT_COLUMNS.length}
            </span>
            <div className={styles.presetTabs} role="group" aria-label="Column presets">
              <button
                type="button"
                className={`${styles.presetBtn} ${activePreset === 'default' ? styles.presetBtnActive : ''}`}
                aria-pressed={activePreset === 'default'}
                onClick={() =>
                  setStudio(prev => ({ ...prev, cols: [...DEFAULT_EXPORT_COLUMNS] }))
                }
              >
                Default
              </button>
              <button
                type="button"
                className={`${styles.presetBtn} ${activePreset === 'minimal' ? styles.presetBtnActive : ''}`}
                aria-pressed={activePreset === 'minimal'}
                onClick={() =>
                  setStudio(prev => ({ ...prev, cols: [...MINIMAL_EXPORT_COLUMNS] }))
                }
              >
                Minimal
              </button>
              <button
                type="button"
                className={`${styles.presetBtn} ${activePreset === 'all' ? styles.presetBtnActive : ''}`}
                aria-pressed={activePreset === 'all'}
                onClick={() =>
                  setStudio(prev => ({ ...prev, cols: [...ALL_EXPORT_COLUMNS] }))
                }
              >
                All
              </button>
            </div>
          </div>

          <div className={styles.chipGroup} role="group" aria-label="Select export columns">
            {EXPORT_COLUMNS.map(col => {
              const active = studio.cols.includes(col.id);
              return (
                <button
                  key={col.id}
                  type="button"
                  data-col-id={col.id}
                  aria-pressed={active}
                  className={`${styles.colChip} ${active ? styles.colChipActive : ''}`}
                  onClick={() => toggleColumn(col.id)}
                >
                  <span className={styles.colCheck} aria-hidden="true">
                    {active ? '✓' : '+'}
                  </span>
                  <span>{col.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Sticky Export Action Bar */}
      <div className={styles.actionBar} role="region" aria-label="Export actions">
        <div className={styles.actionStats} data-testid="export-stats">
          <span>
            <strong data-testid="export-row-count">{rows.length.toLocaleString('en-US')}</strong>{' '}
            {rows.length === 1 ? 'row' : 'rows'}
          </span>
          <span className={styles.statDot}>·</span>
          <span>{activeColumns.length} cols</span>
          <span className={styles.statDot}>·</span>
          <span data-testid="export-csv-size">{csvSizeLabel} CSV</span>
        </div>

        <div className={styles.actionButtons}>
          <button
            type="button"
            className={`${styles.actionBtn} ${copiedKey === 'markdown' ? styles.actionBtnCopied : ''}`}
            onClick={handleCopyMarkdown}
            disabled={!state.loaded}
          >
            {copiedKey === 'markdown' ? '✓ Copied' : 'Copy Markdown'}
          </button>
          <button
            type="button"
            className={`${styles.actionBtn} ${copiedKey === 'tsv' ? styles.actionBtnCopied : ''}`}
            onClick={handleCopyTsv}
            disabled={!state.loaded}
          >
            {copiedKey === 'tsv' ? '✓ Copied' : 'Copy TSV (Sheets)'}
          </button>

          <span className={styles.actionDivider} aria-hidden="true" />

          <button
            type="button"
            className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
            onClick={handleDownloadCsv}
            disabled={!state.loaded}
          >
            Download CSV
          </button>
          <button
            type="button"
            className={styles.actionBtn}
            onClick={handleDownloadJson}
            disabled={!state.loaded}
          >
            Download JSON
          </button>
          <button
            type="button"
            className={styles.actionBtn}
            onClick={handleDownloadNdjson}
            disabled={!state.loaded}
          >
            Download NDJSON
          </button>

          <span className={styles.actionDivider} aria-hidden="true" />

          <button
            type="button"
            className={`${styles.actionBtn} ${copiedKey === 'permalink' ? styles.actionBtnCopied : ''}`}
            onClick={handleCopyPermalink}
          >
            {copiedKey === 'permalink' ? '✓ Copied' : 'Copy Permalink'}
          </button>
        </div>
      </div>

      {/* Zone 2: Preview Sheet */}
      <section className={styles.previewCard} aria-label="Dataset preview">
        <div className={styles.tableScroll} data-testid="export-table-scroll">
          <table className={styles.table} data-testid="export-preview-table">
            <thead>
              <tr>
                {activeColumns.map(col => {
                  const isSorted = studio.sortBy === col.id;
                  const ariaSort = isSorted
                    ? studio.sortDir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none';
                  return (
                    <th
                      key={col.id}
                      scope="col"
                      aria-sort={ariaSort}
                      className={`${styles.th} ${col.align === 'right' ? styles.thRight : ''}`}
                    >
                      <button
                        type="button"
                        data-sort-col={col.id}
                        className={`${styles.thBtn} ${col.align === 'right' ? styles.thBtnRight : ''} ${isSorted ? styles.thBtnActive : ''}`}
                        onClick={() => handleSort(col.id)}
                      >
                        <span>{col.label}</span>
                        {isSorted && (
                          <span className={styles.sortArrow} aria-hidden="true">
                            {studio.sortDir === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {!state.loaded ? (
                Array.from({ length: 10 }).map((_, idx) => (
                  <tr key={idx} className={styles.tr} aria-hidden="true">
                    {activeColumns.map(col => (
                      <td
                        key={col.id}
                        className={`${styles.td} ${col.align === 'right' ? styles.tdRight : ''}`}
                      >
                        <div
                          className={styles.skeletonCell}
                          style={{
                            width: col.id === 'name' ? 120 : col.align === 'right' ? 42 : 68,
                            marginLeft: col.align === 'right' ? 'auto' : undefined,
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))
              ) : previewRows.length === 0 ? (
                <tr>
                  <td colSpan={activeColumns.length}>
                    <div className={styles.emptyState}>
                      <span>No companies match the current filters.</span>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          className={styles.resetBtn}
                          onClick={resetFilters}
                        >
                          Reset filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                previewRows.map(row => (
                  <tr key={row.id} className={styles.tr} data-company-id={row.id}>
                    {activeColumns.map(col => (
                      <td
                        key={col.id}
                        className={`${styles.td} ${col.align === 'right' ? styles.tdRight : ''}`}
                      >
                        {renderCell(row, col)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {state.loaded && rows.length > 0 && (
          <div className={styles.previewFooter} data-testid="export-preview-footer">
            <span>
              {rows.length > PREVIEW_LIMIT ? (
                <>
                  Showing first <strong>{PREVIEW_LIMIT}</strong> of{' '}
                  <strong>{rows.length.toLocaleString('en-US')}</strong> rows · exports include all{' '}
                  {rows.length.toLocaleString('en-US')}
                </>
              ) : (
                <>
                  Showing all <strong>{rows.length.toLocaleString('en-US')}</strong>{' '}
                  {rows.length === 1 ? 'row' : 'rows'}
                </>
              )}
            </span>
            <span>
              Sorted by <strong>{activeSortCol.label}</strong> ({studio.sortDir})
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
