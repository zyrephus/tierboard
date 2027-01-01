'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Logo } from '@/components/Logo';
import { SectorPill } from '@/components/SectorPill';
import { TierEmblem } from '@/components/TierEmblem';
import { tierFor } from '@/lib/tier';
import { isRanked } from '@/lib/company';
import { resolveCardTheme } from '@/lib/cardTheme';
import { useLogoPalette } from '@/lib/useLogoPalette';
import { CardWebGLSurface, type CardWebGLHandle } from './collectible/CardWebGLSurface';
import type { CompanyState } from '@/lib/types';

export interface CollectibleCompanyCardProps {
  company: CompanyState;
  /** Show TierEmblem on detail views; always false on /vote. */
  showTier?: boolean;
  /** Optional explicit overall rank (defaults to company.rank when showTier is true). */
  rank?: number | null;
  /** Optional explicit Aura / Prestige score (kept for prop compatibility). */
  aura?: number | null;
  /** Interactive voting mode handler. Renders as a `<button>` when provided. */
  onSelect?: () => void;
  /** Disable selection/hover motion (e.g. during voting cooldown). */
  disabled?: boolean;
  /** Kept for caller compatibility; not rendered on the card to avoid visual bias. */
  isChampion?: boolean;
  /** Transient picked state after user votes for this card. */
  picked?: boolean;
  /** Transient dimmed state when the opposing card was voted for. */
  dimmed?: boolean;
  /** Kept for caller compatibility. */
  showFooterCta?: boolean;
  /** Kept for caller compatibility. */
  hotkeyLabel?: string;
  /** Optional alignment/side class hint ('left' | 'right'). */
  side?: 'left' | 'right';
  /** Visual presentation variant: 'vote' (matchup card) or 'detail' (company profile card). */
  variant?: 'vote' | 'detail';
  /** Extra classes forwarded to the interactive card element. */
  className?: string;
  /** Custom aria-label for interactive mode. */
  ariaLabel?: string;
  /**
   * Enable the Three.js WebGL shader canvas. Set false on stacked preview/exiting
   * cards so the vote screen strictly stays within a 2-WebGL-context budget.
   */
  useWebGL?: boolean;
  /**
   * Enable interactive hover tilt & button/article semantics.
   * Set false for non-interactive stacked preview/exiting deck cards.
   */
  interactive?: boolean;
}

const MAX_TILT_DEG = 7.5;
const LERP_SPEED = 0.14;
const SETTLE_EPS = 0.0025;

export function CollectibleCompanyCard({
  company,
  showTier = false,
  rank,
  onSelect,
  disabled = false,
  picked = false,
  dimmed = false,
  side,
  variant = onSelect ? 'vote' : 'detail',
  className = '',
  ariaLabel,
  useWebGL = true,
  interactive = true,
}: CollectibleCompanyCardProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const webglRef = useRef<CardWebGLHandle>(null);

  const [rendererMode, setRendererMode] = useState<'webgl' | 'css'>('css');
  const [reducedMotion, setReducedMotion] = useState(false);

  const effectiveRendererMode = useWebGL ? rendererMode : 'css';

  const ranked = isRanked(company);
  const resolvedRank = showTier ? (rank !== undefined ? rank : ranked ? company.rank : null) : null;
  const tier = showTier && resolvedRank != null ? tierFor(resolvedRank) : null;

  const logoPalette = useLogoPalette(company.id, company.logoUrl);

  const theme = useMemo(
    () =>
      resolveCardTheme({
        companyId: company.id,
        sectors: company.sectors,
        showTier,
        tier,
        logoHue: logoPalette.primaryHue,
        logoSecondaryHue: logoPalette.secondaryHue,
      }),
    [company.id, company.sectors, showTier, tier, logoPalette.primaryHue, logoPalette.secondaryHue],
  );

  // Reactive `prefers-reduced-motion: reduce` listener
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Synchronized RAF spring state (updates both DOM 3D tilt & WebGL shader in one tick)
  const motionRef = useRef({
    targetMx: 0.5,
    targetMy: 0.5,
    targetHover: 0,
    mx: 0.5,
    my: 0.5,
    hover: 0,
    rafId: null as number | null,
    startTime: 0,
    visible: true,
  });

  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const applyFrameToDomAndGpu = useCallback((mx: number, my: number, hover: number, timeSec: number) => {
    const stageEl = stageRef.current;
    const tiltEl = tiltRef.current;
    const allowMotion = !reducedMotionRef.current;

    if (tiltEl) {
      if (allowMotion && hover > 0.001) {
        const rotY = (mx - 0.5) * 2 * MAX_TILT_DEG * hover;
        const rotX = (0.5 - my) * 2 * MAX_TILT_DEG * hover;
        const lift = 1 + 0.014 * hover;
        tiltEl.style.transform = `perspective(1050px) rotateX(${rotX.toFixed(3)}deg) rotateY(${rotY.toFixed(3)}deg) scale3d(${lift.toFixed(4)}, ${lift.toFixed(4)}, 1)`;
      } else {
        tiltEl.style.transform = '';
      }
    }

    if (stageEl) {
      stageEl.style.setProperty('--cc-mx', `${(mx * 100).toFixed(2)}%`);
      stageEl.style.setProperty('--cc-my', `${(my * 100).toFixed(2)}%`);
      stageEl.style.setProperty('--cc-hover', hover.toFixed(4));
    }

    webglRef.current?.renderFrame({
      mx: allowMotion ? mx : 0.5,
      my: allowMotion ? my : 0.5,
      hover: allowMotion ? hover : 0,
      time: allowMotion ? timeSec : 0,
    });
  }, []);

  const stopLoop = useCallback(() => {
    const m = motionRef.current;
    if (m.rafId != null) {
      cancelAnimationFrame(m.rafId);
      m.rafId = null;
    }
  }, []);

  const tick = useCallback(
    (now: number) => {
      const m = motionRef.current;
      if (!m.visible || (typeof document !== 'undefined' && document.hidden)) {
        m.rafId = null;
        return;
      }

      if (m.startTime === 0) m.startTime = now;
      const elapsedSec = (now - m.startTime) * 0.001;

      m.mx += (m.targetMx - m.mx) * LERP_SPEED;
      m.my += (m.targetMy - m.my) * LERP_SPEED;
      m.hover += (m.targetHover - m.hover) * LERP_SPEED;

      const settledAtRest =
        m.targetHover === 0 &&
        m.hover < SETTLE_EPS &&
        Math.abs(m.mx - 0.5) < SETTLE_EPS &&
        Math.abs(m.my - 0.5) < SETTLE_EPS;

      if (settledAtRest || reducedMotionRef.current) {
        m.mx = 0.5;
        m.my = 0.5;
        m.hover = 0;
        applyFrameToDomAndGpu(0.5, 0.5, 0, 0);
        m.rafId = null;
        return;
      }

      applyFrameToDomAndGpu(m.mx, m.my, m.hover, elapsedSec);
      m.rafId = requestAnimationFrame(tick);
    },
    [applyFrameToDomAndGpu],
  );

  const ensureLoop = useCallback(() => {
    const m = motionRef.current;
    if (reducedMotionRef.current || !m.visible) return;
    if (m.rafId == null) {
      m.rafId = requestAnimationFrame(tick);
    }
  }, [tick]);

  // Pause RAF when card leaves viewport or tab is hidden; cancel on unmount
  useEffect(() => {
    if (!interactive) return;
    const stageEl = stageRef.current;
    let io: IntersectionObserver | null = null;
    if (stageEl && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        entries => {
          const entry = entries[0];
          const isVisible = Boolean(entry?.isIntersecting);
          motionRef.current.visible = isVisible;
          if (!isVisible) {
            stopLoop();
          } else if (motionRef.current.targetHover > 0) {
            ensureLoop();
          }
        },
        { threshold: 0.01 },
      );
      io.observe(stageEl);
    }

    const onVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else if (motionRef.current.targetHover > 0 && motionRef.current.visible) {
        ensureLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stopLoop();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [interactive, ensureLoop, stopLoop]);

  // Snap to rest immediately if reduced motion turns on or card becomes non-interactive
  useEffect(() => {
    if (reducedMotion || !interactive) {
      stopLoop();
      motionRef.current.targetHover = 0;
      motionRef.current.hover = 0;
      motionRef.current.mx = 0.5;
      motionRef.current.my = 0.5;
      applyFrameToDomAndGpu(0.5, 0.5, 0, 0);
    }
  }, [reducedMotion, interactive, stopLoop, applyFrameToDomAndGpu]);

  // Reset rendererMode to css whenever WebGL is toggled off
  useEffect(() => {
    if (!useWebGL) setRendererMode('css');
  }, [useWebGL]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (reducedMotionRef.current || disabledRef.current || e.pointerType === 'touch') return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
      motionRef.current.targetMx = nx;
      motionRef.current.targetMy = ny;
      motionRef.current.targetHover = 1;
      ensureLoop();
    },
    [ensureLoop],
  );

  const handlePointerLeave = useCallback(() => {
    motionRef.current.targetMx = 0.5;
    motionRef.current.targetMy = 0.5;
    motionRef.current.targetHover = 0;
    if (!reducedMotionRef.current) {
      ensureLoop();
    }
  }, [ensureLoop]);

  const stageStyle = {
    '--cc-back-1': theme.backingPrimary,
    '--cc-back-2': theme.backingSecondary,
    '--cc-back-border': theme.backingBorder,
    '--cc-accent': theme.accentCss,
    '--cc-accent-soft': theme.accentSoftCss,
    '--cc-accent-border': theme.accentBorderCss,
    '--cc-glow': theme.glowCss,
    '--cc-surface-1': theme.surfacePrimaryCss,
    '--cc-surface-2': theme.surfaceSecondaryCss,
    '--cc-surface-corner': theme.surfaceCornerCss,
  } as React.CSSProperties;

  const cardInner = (
    <>
      {useWebGL && (
        <CardWebGLSurface
          ref={webglRef}
          accentRgb={theme.accentRgb}
          secondaryRgb={theme.secondaryRgb}
          picked={picked}
          isChampion={false}
          onModeChange={setRendererMode}
        />
      )}
      <div className="cc-css-fallback" aria-hidden="true" />
      <div className="cc-bezel" aria-hidden="true" />

      <div className="cc-body">
        {/* Top Row: Company Name (left) + Logo (right) on the same line */}
        <div className="cc-head-row">
          <div className="cc-title-group">
            <h2 className="card-name cc-name">{company.name}</h2>
            {company.sectors.length > 0 && (
              <div className="cc-sectors">
                {company.sectors.map(sid => (
                  <SectorPill key={sid} sectorId={sid} size="md" />
                ))}
              </div>
            )}
          </div>
          <div className="cc-logo-wrap">
            <Logo company={company} size={variant === 'detail' ? 54 : 60} />
          </div>
        </div>

        {/* Short company tagline */}
        <p className="cc-tagline">{company.tagline}</p>

        {/* Neutral Metadata Footer (Based full-width, Founded + Stage below so nothing clips) */}
        <dl className="cc-meta-footer">
          <div className="cc-meta-cell cc-meta-cell--full">
            <dt className="cc-meta-key">Based</dt>
            <dd className="cc-meta-val">{company.hqCity ?? '—'}</dd>
          </div>
          <div className="cc-meta-cell">
            <dt className="cc-meta-key">Founded</dt>
            <dd className="cc-meta-val cc-meta-val--mono">
              {company.foundedYear != null ? String(company.foundedYear) : '—'}
            </dd>
          </div>
          <div className="cc-meta-cell cc-meta-cell--right">
            <dt className="cc-meta-key">Stage</dt>
            <dd className="cc-meta-val">{company.stage ?? '—'}</dd>
          </div>
          {showTier && tier && (
            <div className="cc-meta-tier">
              <TierEmblem tier={tier} size={28} />
            </div>
          )}
        </dl>
      </div>

      <div className="cc-glaze" aria-hidden="true" />
    </>
  );

  const stateClasses = [
    'cc-card',
    `cc-card--${variant}`,
    picked ? 'picked' : '',
    dimmed ? 'dimmed' : '',
    side ? `side-${side}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={stageRef}
      className={`cc-stage cc-stage--${variant}${side ? ` cc-stage--${side}` : ''}${!interactive ? ' cc-stage--preview' : ''}${picked ? ' cc-stage--picked' : ''}${dimmed ? ' cc-stage--dimmed' : ''}`}
      style={stageStyle}
      data-renderer={effectiveRendererMode}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-hidden={!interactive || undefined}
    >
      <div ref={tiltRef} className="cc-tilt-shell">
        {!interactive ? (
          <div className={stateClasses} aria-hidden="true">
            {cardInner}
          </div>
        ) : onSelect ? (
          <button
            type="button"
            className={stateClasses}
            onClick={onSelect}
            disabled={disabled}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            aria-label={ariaLabel ?? `Vote for ${company.name}`}
          >
            {cardInner}
          </button>
        ) : (
          <article
            className={stateClasses}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            aria-label={ariaLabel ?? `${company.name} collectible company card`}
          >
            {cardInner}
          </article>
        )}
      </div>
    </div>
  );
}
