'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useShell } from '@/components/Shell';
import { useSectors } from '@/lib/sectors-context';
import { Logo } from '@/components/Logo';
import { SectorPill } from '@/components/SectorPill';
import { tierFor } from '@/lib/tier';
import {
  COMPANY_STAGES,
  DEFAULT_WALL_STATE,
  POSTER_ASPECTS,
  POSTER_PALETTE,
  WORK_POLICIES,
  applyWallLens,
  buildPosterSvg,
  computePosterLayout,
  decodeWallParams,
  describeActiveLens,
  encodeWallParams,
  groupCompaniesByTier,
  hasActiveWallFilter,
} from '@/lib/posterWall';
import type {
  PosterAspect,
  PosterBuildOptions,
  PosterTheme,
  TierGroup,
  WallDensity,
  WallMode,
  WallTier,
  WallViewState,
} from '@/lib/posterWall';
import styles from './wall.module.css';

const TIER_BAND_CLASS: Record<WallTier, string> = {
  S: styles.tierBandS,
  A: styles.tierBandA,
  B: styles.tierBandB,
  C: styles.tierBandC,
  D: styles.tierBandD,
};

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawLeftRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * Pure Canvas 2D 2x PNG rasterizer using strictly CORS-safe monogram tiles
 * and calibrated sRGB hex colors (zero oklch(), zero external image taint).
 */
export async function exportPosterPng(
  groups: readonly TierGroup[],
  options: PosterBuildOptions = {},
): Promise<void> {
  const layout = computePosterLayout(groups, options);
  const { width, height, theme, padX, padY } = layout;
  const dpr = 2;
  const scale = Math.max(0.68, width / 1920);
  const sansFont = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  const monoFont = "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(dpr, dpr);

  // Background fill
  ctx.fillStyle = theme === 'grid' ? POSTER_PALETTE.gridBg : POSTER_PALETTE.paperBg;
  ctx.fillRect(0, 0, width, height);

  // Light editorial gridlines
  if (theme === 'grid') {
    const step = Math.round(48 * scale);
    ctx.strokeStyle = POSTER_PALETTE.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < width; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    for (let y = step; y < height; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();
  }

  // Subtle outer archival frame
  drawRoundedRectPath(ctx, 12, 12, width - 24, height - 24, 12);
  ctx.strokeStyle = POSTER_PALETTE.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Header brand mark
  const markSize = Math.round(28 * scale);
  const markY = padY + 4;
  drawRoundedRectPath(ctx, padX, markY, markSize, markSize, 6);
  ctx.fillStyle = POSTER_PALETTE.text;
  ctx.fill();

  const cx = padX + markSize / 2;
  const cy = markY + markSize / 2;
  const dh = Math.round(markSize * 0.24);
  ctx.beginPath();
  ctx.moveTo(cx, cy - dh);
  ctx.lineTo(cx + dh, cy);
  ctx.lineTo(cx, cy + dh);
  ctx.lineTo(cx - dh, cy);
  ctx.closePath();
  ctx.fillStyle = POSTER_PALETTE.gridBg;
  ctx.fill();

  // Header title & subtitle
  const titleX = padX + markSize + Math.round(14 * scale);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = POSTER_PALETTE.text;
  ctx.font = `600 ${Math.round(28 * scale)}px ${sansFont}`;
  ctx.fillText(layout.title, titleX, markY + Math.round(22 * scale));

  ctx.fillStyle = POSTER_PALETTE.textMuted;
  ctx.font = `500 ${Math.round(13 * scale)}px ${monoFont}`;
  ctx.fillText(layout.subtitle, titleX, markY + Math.round(44 * scale));

  // Right header stats & optional active lens pill
  const rightX = width - padX;
  ctx.textAlign = 'right';
  ctx.fillStyle = POSTER_PALETTE.text;
  ctx.font = `600 ${Math.round(12 * scale)}px ${monoFont}`;
  ctx.fillText(layout.statsText, rightX, markY + Math.round(18 * scale));

  if (layout.lensBadge) {
    const badgeFontSize = Math.round(11 * scale);
    ctx.font = `600 ${badgeFontSize}px ${monoFont}`;
    const textW = ctx.measureText(layout.lensBadge).width;
    const badgeW = Math.min(460, Math.max(110, Math.round(textW + 24)));
    const badgeH = Math.round(24 * scale);
    const badgeX = rightX - badgeW;
    const badgeY = markY + Math.round(28 * scale);

    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 5);
    ctx.fillStyle = POSTER_PALETTE.accentBg;
    ctx.fill();
    ctx.strokeStyle = POSTER_PALETTE.accentSoft;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = POSTER_PALETTE.accentText;
    ctx.fillText(layout.lensBadge, badgeX + badgeW / 2, badgeY + Math.round(badgeH * 0.68));
  } else {
    ctx.fillStyle = POSTER_PALETTE.textDim;
    ctx.font = `500 ${Math.round(11 * scale)}px ${monoFont}`;
    ctx.fillText(
      `${layout.aspect.shortLabel} · ${layout.density.toUpperCase()}`,
      rightX,
      markY + Math.round(42 * scale),
    );
  }

  // Header divider
  const dividerY = padY + layout.headerHeight - Math.round(12 * scale);
  ctx.beginPath();
  ctx.moveTo(padX, dividerY + 0.5);
  ctx.lineTo(width - padX, dividerY + 0.5);
  ctx.strokeStyle = POSTER_PALETTE.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Tier Bands
  for (const band of layout.bands) {
    const radius = 10;
    drawRoundedRectPath(ctx, band.x, band.y, band.w, band.h, radius);
    ctx.fillStyle = POSTER_PALETTE.surface;
    ctx.fill();
    ctx.strokeStyle = POSTER_PALETTE.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left-edge borderless gradient spine
    const grad = ctx.createLinearGradient(band.x, band.y, band.x, band.y + band.h);
    grad.addColorStop(0, band.meta.gradStart);
    grad.addColorStop(1, band.meta.gradEnd);
    drawLeftRoundedRectPath(ctx, band.x, band.y, band.spineW, band.h, radius);
    ctx.fillStyle = grad;
    ctx.fill();

    const spineCenterX = band.x + band.spineW / 2;
    const compactSpine = band.h < 68;
    if (compactSpine) {
      ctx.textAlign = 'left';
      ctx.fillStyle = band.meta.ink;
      ctx.font = `700 ${Math.round(22 * scale)}px ${monoFont}`;
      ctx.fillText(band.tier, band.x + 18, band.y + Math.round(band.h * 0.64));

      ctx.textAlign = 'right';
      ctx.fillStyle = band.meta.subtleInk;
      ctx.font = `600 ${Math.round(10 * scale)}px ${monoFont}`;
      ctx.fillText(band.countLabel, band.x + band.spineW - 12, band.y + Math.round(band.h * 0.58));
    } else {
      const midY = band.y + band.h / 2;
      ctx.textAlign = 'center';
      ctx.fillStyle = band.meta.ink;
      ctx.font = `700 ${Math.round(30 * scale)}px ${monoFont}`;
      ctx.fillText(band.tier, spineCenterX, midY - Math.round(4 * scale));

      ctx.fillStyle = band.meta.subtleInk;
      ctx.font = `600 ${Math.round(10 * scale)}px ${monoFont}`;
      ctx.fillText(`${band.countLabel} · ${band.meta.rangeLabel}`, spineCenterX, midY + Math.round(15 * scale));

      if (band.auraRangeLabel !== '—') {
        ctx.font = `500 ${Math.round(10 * scale)}px ${monoFont}`;
        ctx.fillText(band.auraRangeLabel, spineCenterX, midY + Math.round(30 * scale));
      }
    }

    if (band.emptyLabel) {
      ctx.textAlign = 'left';
      ctx.fillStyle = POSTER_PALETTE.textDim;
      ctx.font = `500 ${Math.round(11 * scale)}px ${monoFont}`;
      ctx.fillText(band.emptyLabel, band.x + band.spineW + 20, band.y + Math.round(band.h * 0.57));
    }

    // Tiles
    for (const tile of band.tiles) {
      ctx.save();
      ctx.globalAlpha = tile.dimmed ? 0.18 : 1;

      drawRoundedRectPath(ctx, tile.x, tile.y, tile.w, tile.h, 7);
      ctx.fillStyle = tile.highlighted ? POSTER_PALETTE.accentBg : POSTER_PALETTE.surface;
      ctx.fill();
      ctx.strokeStyle = tile.highlighted ? POSTER_PALETTE.accent : POSTER_PALETTE.border;
      ctx.lineWidth = tile.highlighted ? 1.5 : 1;
      ctx.stroke();

      // CORS-safe monogram tile
      const monoSize = Math.min(tile.h - 10, Math.round((layout.density === 'compact' ? 20 : 24) * scale));
      const monoX = tile.x + 7;
      const monoY = tile.y + Math.round((tile.h - monoSize) / 2);

      drawRoundedRectPath(ctx, monoX, monoY, monoSize, monoSize, 4);
      ctx.fillStyle = tile.monogramColors.bg;
      ctx.fill();
      ctx.strokeStyle = tile.monogramColors.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = tile.monogramColors.fg;
      ctx.font = `600 ${Math.max(8, Math.round(monoSize * 0.44))}px ${monoFont}`;
      ctx.fillText(tile.monogram, monoX + monoSize / 2, monoY + Math.round(monoSize * 0.68));

      const textX = monoX + monoSize + 7;
      const nameFontSize = Math.max(9, Math.round((layout.density === 'compact' ? 11.5 : 12.5) * scale));
      const metaFontSize = Math.max(8, Math.round(10 * scale));
      ctx.textAlign = 'left';

      if (layout.density === 'compact') {
        ctx.fillStyle = POSTER_PALETTE.text;
        ctx.font = `500 ${nameFontSize}px ${sansFont}`;
        ctx.fillText(tile.displayName, textX, tile.y + Math.round(tile.h * 0.63));
      } else if (layout.density === 'editorial') {
        ctx.fillStyle = POSTER_PALETTE.text;
        ctx.font = `600 ${nameFontSize}px ${sansFont}`;
        ctx.fillText(tile.displayName, textX, tile.y + Math.round(tile.h * 0.37));
        if (tile.metaLine) {
          ctx.fillStyle = POSTER_PALETTE.textMuted;
          ctx.font = `500 ${metaFontSize}px ${monoFont}`;
          ctx.fillText(tile.metaLine, textX, tile.y + Math.round(tile.h * 0.62));
        }
        if (tile.secondaryLine) {
          ctx.fillStyle = POSTER_PALETTE.textDim;
          ctx.font = `500 ${Math.max(8, metaFontSize - 1)}px ${monoFont}`;
          ctx.fillText(tile.secondaryLine, textX, tile.y + Math.round(tile.h * 0.85));
        }
      } else {
        const hasMeta = Boolean(tile.metaLine);
        ctx.fillStyle = POSTER_PALETTE.text;
        ctx.font = `500 ${nameFontSize}px ${sansFont}`;
        ctx.fillText(
          tile.displayName,
          textX,
          hasMeta ? tile.y + Math.round(tile.h * 0.44) : tile.y + Math.round(tile.h * 0.62),
        );
        if (tile.metaLine) {
          ctx.fillStyle = POSTER_PALETTE.textMuted;
          ctx.font = `500 ${metaFontSize}px ${monoFont}`;
          ctx.fillText(tile.metaLine, textX, tile.y + Math.round(tile.h * 0.78));
        }
      }

      ctx.restore();
    }

    if (band.overflowCount > 0 && band.overflowBox) {
      const ob = band.overflowBox;
      ctx.save();
      drawRoundedRectPath(ctx, ob.x, ob.y, ob.w, ob.h, 7);
      ctx.fillStyle = POSTER_PALETTE.surfaceSoft;
      ctx.fill();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = POSTER_PALETTE.borderStrong;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'center';
      ctx.fillStyle = POSTER_PALETTE.textMuted;
      ctx.font = `600 ${Math.max(9, Math.round(11 * scale))}px ${monoFont}`;
      ctx.fillText(`+${band.overflowCount} more`, ob.x + ob.w / 2, ob.y + Math.round(ob.h * 0.61));
      ctx.restore();
    }
  }

  // Footer stamp
  ctx.textAlign = 'left';
  ctx.fillStyle = POSTER_PALETTE.text;
  ctx.font = `600 ${Math.round(12 * scale)}px ${monoFont}`;
  ctx.fillText(layout.stamp, padX, layout.footerY);

  ctx.textAlign = 'right';
  ctx.fillStyle = POSTER_PALETTE.textDim;
  ctx.font = `500 ${Math.round(11 * scale)}px ${monoFont}`;
  ctx.fillText(
    'Community Bradley-Terry Prestige Index · S <= 20 · A 21–50 · B 51–100 · C 101–200 · D 201+',
    width - padX,
    layout.footerY,
  );

  const blob = await new Promise<Blob | null>(resolve => {
    canvas.toBlob(b => resolve(b), 'image/png');
  });
  if (blob) {
    triggerBlobDownload(blob, `tierboard-wall-${layout.aspect.id}.png`);
  }
}

export function PosterWallScreen() {
  const { state } = useShell();
  const sectors = useSectors();
  const searchParams = useSearchParams();

  const [view, setView] = useState<WallViewState>(() =>
    decodeWallParams(searchParams?.toString() ?? ''),
  );
  const [copied, setCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Keep URL query params synced with view state so reloads and shared links restore exact lens.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const qs = encodeWallParams(view);
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [view]);

  const sortedSectors = useMemo(
    () => [...sectors].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })),
    [sectors],
  );

  const tierGroups = useMemo(
    () => groupCompaniesByTier(state.companies, tierFor),
    [state.companies],
  );

  const activeFilterObj = useMemo(
    () => ({
      sector: view.sector,
      stage: view.stage,
      workPolicy: view.workPolicy,
      query: view.query,
    }),
    [view.sector, view.stage, view.workPolicy, view.query],
  );

  const lensResult = useMemo(
    () => applyWallLens(tierGroups, activeFilterObj, view.mode),
    [tierGroups, activeFilterObj, view.mode],
  );

  const hasFilter = useMemo(() => hasActiveWallFilter(activeFilterObj), [activeFilterObj]);
  const activeLensLabel = useMemo(
    () => describeActiveLens(activeFilterObj, view.mode, sortedSectors),
    [activeFilterObj, view.mode, sortedSectors],
  );
  const currentAspect = POSTER_ASPECTS[view.aspect];

  const updateView = useCallback((patch: Partial<WallViewState>) => {
    setView(prev => ({ ...prev, ...patch }));
  }, []);

  const resetFilters = useCallback(() => {
    setView(prev => ({
      ...prev,
      sector: DEFAULT_WALL_STATE.sector,
      stage: DEFAULT_WALL_STATE.stage,
      workPolicy: DEFAULT_WALL_STATE.workPolicy,
      query: DEFAULT_WALL_STATE.query,
    }));
  }, []);

  const exportOptions: PosterBuildOptions = useMemo(
    () => ({
      aspect: view.aspect,
      theme: view.theme,
      density: view.density,
      mode: view.mode,
      filter: activeFilterObj,
      showAura: view.showAura,
      showRanks: view.showRanks,
      totalVotes: state.totalVotes,
      sectors: sortedSectors,
    }),
    [
      view.aspect,
      view.theme,
      view.density,
      view.mode,
      activeFilterObj,
      view.showAura,
      view.showRanks,
      state.totalVotes,
      sortedSectors,
    ],
  );

  const handleDownloadSvg = useCallback(() => {
    const svg = buildPosterSvg(tierGroups, exportOptions);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerBlobDownload(blob, `tierboard-wall-${view.aspect}.svg`);
  }, [tierGroups, exportOptions, view.aspect]);

  const handleDownloadPng = useCallback(async () => {
    if (exportingPng) return;
    setExportingPng(true);
    try {
      await exportPosterPng(tierGroups, exportOptions);
    } finally {
      setExportingPng(false);
    }
  }, [exportingPng, tierGroups, exportOptions]);

  const handleCopyLink = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const qs = encodeWallParams(view);
    const shareUrl = `${window.location.origin}${window.location.pathname}${qs ? `?${qs}` : ''}`;
    let didCopy = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        didCopy = true;
      }
    } catch {
      didCopy = false;
    }

    if (!didCopy && typeof document !== 'undefined') {
      const area = document.createElement('textarea');
      area.value = shareUrl;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        didCopy = document.execCommand('copy');
      } catch {
        didCopy = false;
      }
      document.body.removeChild(area);
    }

    if (didCopy) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 1800);
    }
  }, [view]);

  const logoSize = view.density === 'compact' ? 20 : view.density === 'editorial' ? 30 : 26;

  return (
    <section
      className={styles.wallScreen}
      data-testid="poster-wall-screen"
      data-density={view.density}
      data-mode={view.mode}
      data-theme={view.theme}
      data-aspect={view.aspect}
    >
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerText}>
          <span className={styles.eyebrow}>FULL-BOARD INDEX · POSTER EDITION</span>
          <h1 className={styles.title}>Tier Poster Wall</h1>
          <div className={styles.metaStrip}>
            {state.loaded ? (
              <>
                <span>
                  <strong>{lensResult.totalRanked.toLocaleString('en-US')}</strong> ranked companies
                </span>
                {hasFilter && (
                  <>
                    <span className={styles.metaDot}>·</span>
                    <span>
                      <strong>{lensResult.matchedCount.toLocaleString('en-US')}</strong> matching
                    </span>
                  </>
                )}
                <span className={styles.metaDot}>·</span>
                <span>
                  <strong>{Math.round(state.totalVotes).toLocaleString('en-US')}</strong> total votes
                </span>
                <span className={`${styles.metaDot} ${styles.metaDotLast}`}>·</span>
                <span className={styles.aspectPill}>
                  {currentAspect.shortLabel} · {currentAspect.width}×{currentAspect.height}
                </span>
              </>
            ) : (
              <span className="skeleton" style={{ width: 260, height: 13 }} />
            )}
          </div>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={handleDownloadSvg}
            disabled={!state.loaded}
          >
            <svg className={styles.btnIcon} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Download SVG
          </button>

          <button
            type="button"
            className={styles.btnPrimary}
            onClick={handleDownloadPng}
            disabled={!state.loaded || exportingPng}
          >
            <svg className={styles.btnIcon} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            {exportingPng ? 'Rendering…' : 'Download PNG (2×)'}
          </button>

          <button
            type="button"
            className={`${styles.btnSecondary} ${copied ? styles.btnCopied : ''}`}
            onClick={handleCopyLink}
          >
            <svg className={styles.btnIcon} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
            {copied ? 'Copied Link' : 'Copy Link'}
          </button>
        </div>
      </header>

      {/* Editorial Controls Toolbar */}
      <div className={styles.toolbar} role="region" aria-label="Poster wall controls">
        {/* Band 1: Highlight / Spotlight Lens */}
        <div className={styles.toolbarRow}>
          <div className={styles.controlGroup}>
            <label htmlFor="wall-sector-select" className={styles.controlLabel}>
              Sector
            </label>
            <select
              id="wall-sector-select"
              className={styles.select}
              value={view.sector}
              onChange={e => updateView({ sector: e.target.value })}
            >
              <option value="all">All sectors</option>
              {sortedSectors.map(sector => (
                <option key={sector.id} value={sector.id}>
                  {sector.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.controlGroup}>
            <label htmlFor="wall-stage-select" className={styles.controlLabel}>
              Stage
            </label>
            <select
              id="wall-stage-select"
              className={styles.select}
              value={view.stage}
              onChange={e => updateView({ stage: e.target.value })}
            >
              <option value="all">All stages</option>
              {COMPANY_STAGES.map(stage => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.controlGroup}>
            <label htmlFor="wall-policy-select" className={styles.controlLabel}>
              Work Policy
            </label>
            <select
              id="wall-policy-select"
              className={styles.select}
              value={view.workPolicy}
              onChange={e => updateView({ workPolicy: e.target.value })}
            >
              <option value="all">All policies</option>
              {WORK_POLICIES.map(policy => (
                <option key={policy} value={policy}>
                  {policy}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.controlGroup}>
            <label htmlFor="wall-search-input" className={styles.controlLabel}>
              Query
            </label>
            <div className={styles.searchWrap}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.5" y2="16.5" />
              </svg>
              <input
                id="wall-search-input"
                type="text"
                className={styles.searchInput}
                placeholder="Highlight firm…"
                value={view.query}
                onChange={e => updateView({ query: e.target.value })}
              />
              {view.query && (
                <button
                  type="button"
                  className={styles.clearSearch}
                  aria-label="Clear search"
                  onClick={() => updateView({ query: '' })}
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <div className={`${styles.controlGroup} ${styles.controlGroupWide}`}>
            <span className={styles.controlLabel}>Lens Mode</span>
            <div className={styles.segmented} role="group" aria-label="Lens mode">
              {(['spotlight', 'filter'] as WallMode[]).map(mode => (
                <button
                  key={mode}
                  type="button"
                  className={`${styles.segBtn} ${view.mode === mode ? styles.segBtnActive : ''}`}
                  aria-pressed={view.mode === mode}
                  onClick={() => updateView({ mode })}
                >
                  {mode === 'spotlight' ? 'Spotlight' : 'Filter'}
                </button>
              ))}
            </div>
          </div>

          {hasFilter && (
            <button type="button" className={styles.resetBtn} onClick={resetFilters}>
              Reset Lens
            </button>
          )}
        </div>

        <div className={styles.toolbarDivider} />

        {/* Band 2: Density, Frame, Aspect & Data Toggles */}
        <div className={styles.toolbarRow}>
          <div className={`${styles.controlGroup} ${styles.controlGroupWide}`}>
            <span className={styles.controlLabel}>Density</span>
            <div className={styles.segmented} role="group" aria-label="Tile density">
              {([
                ['compact', 'Compact'],
                ['balanced', 'Balanced'],
                ['editorial', 'Editorial'],
              ] as [WallDensity, string][]).map(([densityKey, label]) => (
                <button
                  key={densityKey}
                  type="button"
                  className={`${styles.segBtn} ${view.density === densityKey ? styles.segBtnActive : ''}`}
                  aria-pressed={view.density === densityKey}
                  onClick={() => updateView({ density: densityKey })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className={`${styles.controlGroup} ${styles.controlGroupWide}`}>
            <span className={styles.controlLabel}>Frame</span>
            <div className={styles.segmented} role="group" aria-label="Poster frame theme">
              {([
                ['grid', 'Light Grid'],
                ['paper', 'Paper'],
              ] as [PosterTheme, string][]).map(([themeKey, label]) => (
                <button
                  key={themeKey}
                  type="button"
                  className={`${styles.segBtn} ${view.theme === themeKey ? styles.segBtnActive : ''}`}
                  aria-pressed={view.theme === themeKey}
                  onClick={() => updateView({ theme: themeKey })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className={`${styles.controlGroup} ${styles.controlGroupWide}`}>
            <span className={styles.controlLabel}>Export Aspect</span>
            <div className={styles.segmented} role="group" aria-label="Export aspect ratio">
              {(['16x9', 'social', 'print'] as PosterAspect[]).map(aspectKey => (
                <button
                  key={aspectKey}
                  type="button"
                  className={`${styles.segBtn} ${view.aspect === aspectKey ? styles.segBtnActive : ''}`}
                  aria-pressed={view.aspect === aspectKey}
                  onClick={() => updateView({ aspect: aspectKey })}
                >
                  {POSTER_ASPECTS[aspectKey].shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className={`${styles.controlGroup} ${styles.controlGroupWide}`}>
            <span className={styles.controlLabel}>Labels</span>
            <div className={styles.togglesRow}>
              <button
                type="button"
                className={`${styles.toggleChip} ${view.showAura ? styles.toggleChipActive : ''}`}
                aria-pressed={view.showAura}
                onClick={() => updateView({ showAura: !view.showAura })}
              >
                <span className={styles.toggleDot} aria-hidden="true" />
                Show Aura
              </button>
              <button
                type="button"
                className={`${styles.toggleChip} ${view.showRanks ? styles.toggleChipActive : ''}`}
                aria-pressed={view.showRanks}
                onClick={() => updateView({ showRanks: !view.showRanks })}
              >
                <span className={styles.toggleDot} aria-hidden="true" />
                Show Ranks
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* The Poster Wall Frame */}
      <div
        className={`${styles.posterFrame} ${
          view.theme === 'grid' ? styles.posterFrameGrid : styles.posterFramePaper
        }`}
        data-testid="poster-frame"
      >
        <div className={styles.posterMasthead}>
          <div className={styles.mastheadBrand}>
            <div className={styles.mastheadMark} aria-hidden="true">
              <span className={styles.mastheadMarkInner} />
            </div>
            <span className={styles.mastheadTitle}>TIERBOARD</span>
            <span className={styles.mastheadSub}>/ LIVE PRESTIGE POSTER</span>
          </div>

          <div className={styles.mastheadRight}>
            {activeLensLabel && <span className={styles.lensBadge}>{activeLensLabel}</span>}
            {state.loaded && (
              <span className={styles.mastheadCount}>
                {hasFilter
                  ? `${lensResult.matchedCount} matched / ${lensResult.totalRanked} ranked`
                  : `${lensResult.totalRanked} ranked · S–D tiers`}
              </span>
            )}
          </div>
        </div>

        <div className={styles.wallRows}>
          {!state.loaded
            ? ['S', 'A', 'B', 'C', 'D'].map(tier => (
                <div key={tier} className={styles.skeletonRow} aria-hidden="true">
                  <div className={styles.skeletonBand} />
                  <div className={styles.skeletonTiles}>
                    {Array.from({ length: tier === 'S' ? 8 : 4 }).map((_, i) => (
                      <div key={i} className="skeleton" style={{ width: 132, height: 38, borderRadius: 7 }} />
                    ))}
                  </div>
                </div>
              ))
            : lensResult.groups.map(group => {
                const isEmpty = group.items.length === 0;
                const auraRange =
                  group.minAura !== null && group.maxAura !== null
                    ? group.minAura === group.maxAura
                      ? `${group.maxAura}`
                      : `${group.minAura}–${group.maxAura}`
                    : '—';
                const countDisplay =
                  hasFilter && view.mode === 'spotlight'
                    ? `${group.matchedInTier}/${group.totalInTier}`
                    : `${group.items.length}`;

                return (
                  <section
                    key={group.tier}
                    className={`${styles.tierRow} ${isEmpty ? styles.tierRowEmpty : ''}`}
                    data-tier={group.tier}
                    data-testid={`tier-band-${group.tier}`}
                    data-count={group.items.length}
                    aria-label={`Tier ${group.tier}`}
                  >
                    <div className={`${styles.tierBand} ${TIER_BAND_CLASS[group.tier]}`}>
                      <div className={styles.tierBandHead}>
                        <span className={styles.tierLetter}>{group.tier}</span>
                        <span className={styles.tierRange}>{group.rangeLabel}</span>
                      </div>
                      <div className={styles.tierBandStats}>
                        <span className={styles.tierCount} data-testid={`tier-count-${group.tier}`}>
                          {countDisplay}
                        </span>
                        <span className={styles.tierAura}>{auraRange}</span>
                      </div>
                    </div>

                    <div className={styles.tierTiles}>
                      {isEmpty ? (
                        <span className={styles.emptyBandNote}>
                          {hasFilter && view.mode === 'filter'
                            ? 'No matching companies in this tier'
                            : `No ranked companies in ${group.label}`}
                        </span>
                      ) : (
                        group.items.map(({ company, matched, dimmed }) => {
                          const highlighted = hasFilter && view.mode === 'spotlight' && matched;
                          const tileClass =
                            view.density === 'compact'
                              ? styles.tileCompact
                              : view.density === 'editorial'
                                ? styles.tileEditorial
                                : styles.tileBalanced;

                          return (
                            <Link
                              key={company.id}
                              href={`/company/${company.id}`}
                              className={`${styles.tile} ${tileClass}`}
                              data-testid="wall-tile"
                              data-company-id={company.id}
                              data-tier={group.tier}
                              data-dimmed={dimmed ? 'true' : 'false'}
                              data-highlighted={highlighted ? 'true' : 'false'}
                            >
                              <Logo company={company} size={logoSize} />
                              <div className={styles.tileBody}>
                                <div className={styles.tileTopRow}>
                                  <span className={styles.tileName}>{company.name}</span>
                                </div>

                                {view.density !== 'compact' && (view.showRanks || view.showAura) && (
                                  <div className={styles.tileStats}>
                                    {view.showRanks && (
                                      <span className={styles.tileRank}>#{company.wallRank}</span>
                                    )}
                                    {view.showRanks && view.showAura && <span aria-hidden="true">·</span>}
                                    {view.showAura && (
                                      <span className={styles.tileAura}>{Math.round(company.elo)}</span>
                                    )}
                                  </div>
                                )}

                                {view.density === 'editorial' && (
                                  <div className={styles.tileEditorialMeta}>
                                    {company.sectors[0] && (
                                      <SectorPill sectorId={company.sectors[0]} size="sm" />
                                    )}
                                    {company.hqCity && (
                                      <span className={styles.tileHq}>{company.hqCity}</span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </Link>
                          );
                        })
                      )}
                    </div>
                  </section>
                );
              })}
        </div>

        <div className={styles.posterFooter}>
          <span className={styles.footerStamp}>tierboard.xyz/wall</span>
          <span>S ≤20 · A 21–50 · B 51–100 · C 101–200 · D 201+ · Updated hourly</span>
        </div>
      </div>
    </section>
  );
}
