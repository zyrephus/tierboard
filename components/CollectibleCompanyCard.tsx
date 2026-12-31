'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Logo } from '@/components/Logo';
import { TierEmblem } from '@/components/TierEmblem';
import { useSectors } from '@/lib/sectors-context';
import { tierFor } from '@/lib/tier';
import { isRanked } from '@/lib/company';
import { buildCardMetadataRows, resolveCardTheme } from '@/lib/cardTheme';
import { CardWebGLSurface, type CardWebGLHandle } from './collectible/CardWebGLSurface';
import type { CompanyState } from '@/lib/types';

export interface CollectibleCompanyCardProps {
  company: CompanyState;
  /** Show TierEmblem and rank/aura badge (true on /company/[id], false on /vote). */
  showTier?: boolean;
  /** Optional explicit overall rank (defaults to company.rank when showTier is true). */
  rank?: number | null;
  /** Optional explicit Aura / Prestige score (defaults to company.elo when showTier is true). */
  aura?: number | null;
  /** Interactive voting mode handler. Renders as a `<button>` when provided. */
  onSelect?: () => void;
  /** Disable selection/hover motion (e.g. during voting cooldown). */
  disabled?: boolean;
  /** Highlight card as the reigning gauntlet champion. */
  isChampion?: boolean;
  /** Transient picked state after user votes for this card. */
  picked?: boolean;
  /** Transient dimmed state when the opposing card was voted for. */
  dimmed?: boolean;
  /** Display the bottom voting call-to-action strip. */
  showFooterCta?: boolean;
  /** Optional keyboard shortcut badge shown in the footer CTA (e.g. "←" or "→"). */
  hotkeyLabel?: string;
  /** Optional alignment/side class hint ('left' | 'right'). */
  side?: 'left' | 'right';
  /** Visual presentation variant: 'vote' (matchup card) or 'detail' (company profile card). */
  variant?: 'vote' | 'detail';
  /** Extra classes forwarded to the interactive card element. */
  className?: string;
  /** Custom aria-label for interactive mode. */
  ariaLabel?: string;
}

const MAX_TILT_DEG = 9.5;
const LERP_SPEED = 0.14;
const SETTLE_EPS = 0.0025;

export function CollectibleCompanyCard({
  company,
  showTier = false,
  rank,
  aura,
  onSelect,
  disabled = false,
  isChampion = false,
  picked = false,
  dimmed = false,
  showFooterCta = false,
  hotkeyLabel,
  side,
  variant = onSelect ? 'vote' : 'detail',
  className = '',
  ariaLabel,
}: CollectibleCompanyCardProps) {
  const sectors = useSectors();
  const stageRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const webglRef = useRef<CardWebGLHandle>(null);

  const [rendererMode, setRendererMode] = useState<'webgl' | 'css'>('css');
  const [reducedMotion, setReducedMotion] = useState(false);

  const ranked = isRanked(company);
  const resolvedRank = showTier ? (rank !== undefined ? rank : ranked ? company.rank : null) : null;
  const resolvedAura = showTier ? (aura !== undefined ? aura : ranked ? Math.round(company.elo) : null) : null;
  const tier = showTier && resolvedRank != null ? tierFor(resolvedRank) : null;

  const theme = useMemo(
    () =>
      resolveCardTheme({
        companyId: company.id,
        sectors: company.sectors,
        showTier,
        tier,
      }),
    [company.id, company.sectors, showTier, tier],
  );

  const metaRows = useMemo(() => buildCardMetadataRows(company, sectors), [company, sectors]);

  const primarySectorLabel = useMemo(() => {
    const first = company.sectors[0];
    if (!first) return null;
    return sectors.find(s => s.id === first)?.label ?? first;
  }, [company.sectors, sectors]);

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
      if (allowMotion) {
        const px = ((0.5 - mx) * 10 * hover).toFixed(2);
        const py = ((0.5 - my) * 10 * hover).toFixed(2);
        stageEl.style.setProperty('--cc-px', `${px}px`);
        stageEl.style.setProperty('--cc-py', `${py}px`);
      } else {
        stageEl.style.setProperty('--cc-px', '0px');
        stageEl.style.setProperty('--cc-py', '0px');
      }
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
  }, [ensureLoop, stopLoop]);

  // Snap to rest immediately if reduced motion turns on
  useEffect(() => {
    if (reducedMotion) {
      stopLoop();
      motionRef.current.targetHover = 0;
      motionRef.current.hover = 0;
      motionRef.current.mx = 0.5;
      motionRef.current.my = 0.5;
      applyFrameToDomAndGpu(0.5, 0.5, 0, 0);
    }
  }, [reducedMotion, stopLoop, applyFrameToDomAndGpu]);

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
    '--cc-glow': theme.glowCss,
  } as React.CSSProperties;

  const cardInner = (
    <>
      <CardWebGLSurface
        ref={webglRef}
        accentRgb={theme.accentRgb}
        secondaryRgb={theme.secondaryRgb}
        picked={picked}
        isChampion={isChampion}
        onModeChange={setRendererMode}
      />
      <div className="cc-css-fallback" aria-hidden="true" />
      <div className="cc-bezel" aria-hidden="true" />

      <div className="cc-content">
        <div className="cc-top-strip">
          <div className="cc-top-left">
            {isChampion ? (
              <span className="cc-chip cc-chip--champion">
                <span aria-hidden="true">♛</span> Champion
              </span>
            ) : primarySectorLabel ? (
              <span className="cc-chip cc-chip--sector">{primarySectorLabel}</span>
            ) : (
              <span className="cc-chip cc-chip--sector">Tech</span>
            )}
          </div>

          <div className="cc-top-right">
            {showTier && tier ? (
              <div className="cc-tier-badge">
                {resolvedRank != null && <span className="cc-rank-pill">#{resolvedRank}</span>}
                <TierEmblem tier={tier} size={30} />
              </div>
            ) : (
              <span className="cc-edition-mark" aria-hidden="true">
                TB·CARD
              </span>
            )}
          </div>
        </div>

        <div className="cc-header">
          <div className="cc-logo-mount">
            <Logo company={company} size={variant === 'detail' ? 48 : 54} />
          </div>
          <div className="cc-identity">
            <h2 className="card-name cc-name">{company.name}</h2>
            <p className="cc-tagline">{company.tagline}</p>
          </div>
        </div>

        <div className="cc-divider" aria-hidden="true" />

        <dl className="cc-specs">
          {metaRows.map(row => (
            <div className="cc-spec-row" key={row.label}>
              <dt className="cc-spec-key">{row.label}</dt>
              <dd className={`cc-spec-val${row.mono ? ' cc-spec-val--mono' : ''}`} title={row.value}>
                {row.value}
              </dd>
            </div>
          ))}
        </dl>

        {showTier && (resolvedAura != null || resolvedRank != null) && (
          <div className="cc-footer cc-footer--detail">
            <div className="cc-footer-metric">
              <span className="cc-footer-label">AURA</span>
              <span className="cc-footer-value">
                {resolvedAura != null ? resolvedAura.toLocaleString('en-US') : '—'}
              </span>
            </div>
            <div className="cc-footer-metric cc-footer-metric--right">
              <span className="cc-footer-label">RANK</span>
              <span className="cc-footer-value">
                {resolvedRank != null ? `#${resolvedRank}` : 'UNRANKED'}
              </span>
            </div>
          </div>
        )}

        {showFooterCta && (
          <div className="cc-footer cc-footer--cta">
            <span className="cc-cta-text">
              {picked ? `Picked ${company.name}` : `Vote for ${company.name}`}
            </span>
            {hotkeyLabel && <span className="cc-cta-key">{hotkeyLabel}</span>}
          </div>
        )}
      </div>

      <div className="cc-glaze" aria-hidden="true" />
    </>
  );

  const stateClasses = [
    'cc-card',
    `cc-card--${variant}`,
    picked ? 'picked' : '',
    dimmed ? 'dimmed' : '',
    isChampion ? 'cc-card--champion' : '',
    side ? `side-${side}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={stageRef}
      className={`cc-stage cc-stage--${variant}${side ? ` cc-stage--${side}` : ''}${picked ? ' cc-stage--picked' : ''}${dimmed ? ' cc-stage--dimmed' : ''}`}
      style={stageStyle}
      data-renderer={rendererMode}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <div className="cc-stack-back cc-stack-back--far" aria-hidden="true" />
      <div className="cc-stack-back cc-stack-back--near" aria-hidden="true" />

      <div ref={tiltRef} className="cc-tilt-shell">
        {onSelect ? (
          <button
            type="button"
            className={stateClasses}
            onClick={onSelect}
            disabled={disabled}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            aria-label={ariaLabel ?? `Vote for ${company.name}${isChampion ? ' (reigning champion)' : ''}`}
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
