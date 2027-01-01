'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CollectibleCompanyCard } from '@/components/CollectibleCompanyCard';
import { Logo } from '@/components/Logo';
import { SectorPill } from '@/components/SectorPill';
import { TierEmblem } from '@/components/TierEmblem';
import { TrendArrow } from '@/components/leaderboard/TrendArrow';
import { supabase } from '@/lib/supabase';
import { isRanked } from '@/lib/company';
import { tierFor } from '@/lib/tier';
import {
  buildCompareSlug,
  computeCompareSummary,
  formatTeamSize,
  parseCompareSlug,
} from '@/lib/compare';
import { useEloHistory, useEarliestSnapshot } from '@/lib/useEloHistory';
import { useTween, type Vectors } from '@/lib/useTween';
import {
  RANGES,
  RANGE_DAYS,
  lineColor,
  monotoneSampler,
  polyPath,
  fmtTick,
  type RangeKey,
  type Series,
} from '@/lib/chart';
import { monogram } from '@/lib/logo';
import type { CompanyState, MacroRegion, StoreState } from '@/lib/types';
import styles from './compare.module.css';

interface OfficeRow {
  city: string;
  region: string | null;
  macro_region?: MacroRegion | null;
  country: string | null;
  is_hq: boolean;
}

const DAY = 86_400_000;
const CHART_H = 260;
const CHART_PAD = { l: 46, r: 58, t: 16, b: 26 };
const SAMPLES = 128;
const AXIS_KEY = '__axis';

function usePairOffices(aId: string | null, bId: string | null) {
  const [data, setData] = useState<{
    pairKey: string;
    a: OfficeRow[];
    b: OfficeRow[];
  } | null>(null);

  const pairKey = aId && bId ? `${aId}|${bId}` : '';

  useEffect(() => {
    if (!aId || !bId) return;
    let cancelled = false;

    async function load() {
      const [resA, resB] = await Promise.all([
        supabase
          .from('company_offices')
          .select('city, region, macro_region, country, is_hq')
          .eq('company_id', aId!)
          .order('is_hq', { ascending: false }),
        supabase
          .from('company_offices')
          .select('city, region, macro_region, country, is_hq')
          .eq('company_id', bId!)
          .order('is_hq', { ascending: false }),
      ]);
      if (cancelled) return;
      setData({
        pairKey: `${aId}|${bId}`,
        a: (resA.data ?? []) as OfficeRow[],
        b: (resB.data ?? []) as OfficeRow[],
      });
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [aId, bId]);

  const loading = Boolean(pairKey) && data?.pairKey !== pairKey;
  return {
    officesA: data?.pairKey === pairKey ? data.a : [],
    officesB: data?.pairKey === pairKey ? data.b : [],
    loading,
  };
}

function CompareSkeleton() {
  return (
    <div className={styles.page} aria-hidden="true">
      <div className={styles.toolbar}>
        <div className="skeleton" style={{ width: 150, height: 14 }} />
        <div className={styles.toolbarActions}>
          <div className="skeleton" style={{ width: 96, height: 30, borderRadius: 6 }} />
          <div className="skeleton" style={{ width: 88, height: 30, borderRadius: 6 }} />
        </div>
      </div>

      <div className="skeleton" style={{ width: 280, height: 28 }} />

      <div className={styles.skeletonCards}>
        <div className={`skeleton ${styles.skeletonBox}`} style={{ height: 400 }} />
        <div className={`skeleton ${styles.skeletonBox}`} style={{ height: 400 }} />
      </div>

      <div className={`skeleton ${styles.skeletonBox}`} style={{ height: 112 }} />
      <div className={`skeleton ${styles.skeletonBox}`} style={{ height: 320 }} />
    </div>
  );
}

const pairs = (v: number[]) =>
  Array.from({ length: v.length / 2 }, (_, i) => ({ x: v[i * 2], y: v[i * 2 + 1] }));

function DualAuraChart({
  companyA,
  companyB,
}: {
  companyA: CompanyState;
  companyB: CompanyState;
}) {
  const [range, setRange] = useState<RangeKey>('1W');
  const [nonce, setNonce] = useState(0);
  const [hoverTs, setHoverTs] = useState<number | null>(null);
  const [width, setWidth] = useState(820);

  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const ids = useMemo(() => [companyA.id, companyB.id], [companyA.id, companyB.id]);
  const earliest = useEarliestSnapshot();
  const { series, shownRange, loading, error } = useEloHistory(ids, range, nonce);

  const spanDays = earliest ? (Date.now() - earliest) / DAY : 0;
  const rangeAvailable = (r: RangeKey) =>
    r === '1D' || r === 'ALL' || (earliest != null && spanDays >= RANGE_DAYS[r]);

  useEffect(() => {
    if (earliest != null && !rangeAvailable(range)) setRange('1D');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [earliest]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = Math.max(width, 280);
  const PW = W - CHART_PAD.l - CHART_PAD.r;
  const PH = CHART_H - CHART_PAD.t - CHART_PAD.b;

  const geo = useMemo(() => {
    const now = Date.now();
    const allPts = series.flatMap(s => s.points);
    if (allPts.length === 0) return null;

    const minT = Math.min(...allPts.map(p => p.t));
    const start = shownRange === 'ALL' ? minT : Math.max(minT, now - RANGE_DAYS[shownRange] * DAY);
    const end = now;
    const vis = allPts.filter(p => p.t >= start);
    const elos = (vis.length ? vis : allPts).map(p => p.elo);
    let lo = Math.min(...elos);
    let hi = Math.max(...elos);
    const padv = Math.max(8, (hi - lo) * 0.1);
    lo -= padv;
    hi += padv;

    const x = (t: number) => CHART_PAD.l + ((t - start) / (end - start || 1)) * PW;
    const y = (e: number) => CHART_PAD.t + (1 - (e - lo) / (hi - lo || 1)) * PH;

    const lines = series
      .map(s => {
        const pts = s.points.filter(p => p.t >= start).sort((a, b) => a.t - b.t);
        if (pts.length === 0) return { id: s.companyId, pts, coords: [] };
        const raw = pts.map(p => ({ x: x(p.t), y: y(p.elo) }));
        const at = monotoneSampler(raw);
        const x0 = raw[0].x;
        const x1 = Math.max(raw[raw.length - 1].x, x0 + 1);
        const coords = Array.from({ length: SAMPLES }, (_, i) => {
          const px = x0 + ((x1 - x0) * i) / (SAMPLES - 1);
          return { x: px, y: at(px) };
        });
        return { id: s.companyId, pts, coords };
      })
      .filter(l => l.pts.length > 0);

    const yTicks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
    const xTicks = Array.from({ length: 4 }, (_, i) => start + ((end - start) * i) / 3);
    const union = Array.from(
      new Set(series.flatMap(s => s.points.filter(p => p.t >= start).map(p => p.t))),
    ).sort((u, v) => u - v);

    return { start, end, lo, hi, x, y, lines, yTicks, xTicks, union };
  }, [series, shownRange, PW, PH]);

  const targets = useMemo(() => {
    const t: Vectors = {};
    if (!geo) return t;
    t[AXIS_KEY] = [geo.lo, geo.hi];
    for (const l of geo.lines) t[l.id] = l.coords.flatMap(c => [c.x, c.y]);
    return t;
  }, [geo]);

  const tw = useTween(targets);
  const [lo, hi] = tw[AXIS_KEY] ?? targets[AXIS_KEY] ?? [0, 0];

  const colorA = lineColor(companyA.id);
  const colorB = lineColor(companyB.id);
  const companyById: Record<string, CompanyState> = {
    [companyA.id]: companyA,
    [companyB.id]: companyB,
  };

  const valueAt = (s: Series | undefined, ts: number): number | null => {
    if (!s || s.points.length === 0) return null;
    let best = s.points[0];
    let bestDist = Infinity;
    for (const p of s.points) {
      const d = Math.abs(p.t - ts);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best.elo;
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!geo || geo.union.length === 0 || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const vbX = ((e.clientX - rect.left) / rect.width) * W;
    let nearest = geo.union[0];
    let best = Infinity;
    for (const t of geo.union) {
      const d = Math.abs(geo.x(t) - vbX);
      if (d < best) {
        best = d;
        nearest = t;
      }
    }
    setHoverTs(nearest);
  };

  const hoverX = hoverTs != null && geo ? geo.x(hoverTs) : 0;
  const tipLeft = hoverX > CHART_PAD.l + PW / 2;

  return (
    <section className={styles.panel} aria-label="Dual-line Aura history">
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}>Aura History</h2>
        </div>

        <div className={styles.chartLegend}>
          <span className={styles.legendItem}>
            <span className={styles.legendSwatch} style={{ background: colorA }} aria-hidden="true" />
            <span>{companyA.name}</span>
            <span className={styles.legendElo}>{Math.round(companyA.elo)}</span>
          </span>
          <span className={styles.legendItem}>
            <span className={styles.legendSwatch} style={{ background: colorB }} aria-hidden="true" />
            <span>{companyB.name}</span>
            <span className={styles.legendElo}>{Math.round(companyB.elo)}</span>
          </span>
        </div>

        <div className={styles.rangeTabs} role="tablist" aria-label="Aura history timeframe">
          {RANGES.map(r => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={range === r}
              disabled={!rangeAvailable(r)}
              className={styles.rangeTab}
              onClick={() => setRange(r)}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.chartWrap} ref={wrapRef}>
        {error ? (
          <div className={styles.chartEmpty}>
            <span>Couldn&apos;t load Aura history.</span>
            <button type="button" className={styles.ghostBtn} onClick={() => setNonce(n => n + 1)}>
              Retry
            </button>
          </div>
        ) : loading && !geo ? (
          <div className="skeleton" style={{ height: CHART_H, width: '100%' }} />
        ) : !geo ? (
          <div className={styles.chartEmpty}>Not enough historical snapshots in this range yet.</div>
        ) : (
          <>
            <svg
              ref={svgRef}
              className={styles.chartSvg}
              viewBox={`0 0 ${W} ${CHART_H}`}
              role="img"
              aria-label={`Aura history for ${companyA.name} vs ${companyB.name}, ${shownRange}`}
              onPointerMove={onMove}
              onPointerLeave={() => setHoverTs(null)}
            >
              {geo.yTicks.map((_, i) => {
                const gy = CHART_PAD.t + PH * (1 - i / 4);
                return (
                  <g key={i}>
                    <line className="grid-line" x1={CHART_PAD.l} y1={gy} x2={CHART_PAD.l + PW} y2={gy} />
                    <text className="axis-label" x={CHART_PAD.l - 8} y={gy + 3} textAnchor="end">
                      {(lo + ((hi - lo) * i) / 4).toFixed(0)}
                    </text>
                  </g>
                );
              })}

              {geo.xTicks.map((t, i) => (
                <text
                  key={i}
                  className="axis-label"
                  x={geo.x(t)}
                  y={CHART_H - 8}
                  textAnchor={i === 0 ? 'start' : i === geo.xTicks.length - 1 ? 'end' : 'middle'}
                >
                  {fmtTick(t, shownRange)}
                </text>
              ))}

              {hoverTs != null && (
                <line
                  className="crosshair"
                  x1={hoverX}
                  y1={CHART_PAD.t}
                  x2={hoverX}
                  y2={CHART_PAD.t + PH}
                />
              )}

              {geo.lines.map(l => {
                const coords = pairs(tw[l.id] ?? targets[l.id]);
                const last = coords[coords.length - 1];
                if (!last) return null;
                const lastElo = lo + (1 - (last.y - CHART_PAD.t) / PH) * (hi - lo);
                const stroke = lineColor(l.id);
                const hoveredVal =
                  hoverTs != null ? valueAt(series.find(s => s.companyId === l.id), hoverTs) : null;
                return (
                  <g key={l.id}>
                    <path d={polyPath(coords)} fill="none" stroke={stroke} strokeWidth={2} />
                    <circle cx={last.x} cy={last.y} r={3.5} fill={stroke} stroke="var(--bg-elev)" strokeWidth={1.5} />
                    <text className="endpoint-label" x={last.x + 6} y={last.y + 3} fill={stroke}>
                      {monogram(companyById[l.id]?.name ?? l.id)} {lastElo.toFixed(0)}
                    </text>
                    {hoverTs != null && hoveredVal != null && (
                      <circle cx={hoverX} cy={geo.y(hoveredVal)} r={3} fill={stroke} />
                    )}
                  </g>
                );
              })}

              {hoverTs != null && (
                <g transform={`translate(${tipLeft ? hoverX - 160 : hoverX + 12}, ${CHART_PAD.t + 6})`}>
                  <rect className="tip" width={148} height={64} rx={7} />
                  <text className="tip-date" x={10} y={16}>
                    {new Date(hoverTs).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </text>
                  {[companyA, companyB].map((co, i) => {
                    const val = valueAt(series.find(s => s.companyId === co.id), hoverTs);
                    return (
                      <text key={co.id} className="tip-row" x={10} y={36 + i * 16}>
                        <tspan fill={lineColor(co.id)}>●</tspan>
                        <tspan fill="var(--text)"> {monogram(co.name)}</tspan>
                        <tspan x={138} textAnchor="end" fill="var(--text)" fontWeight={500}>
                          {val != null ? val.toFixed(0) : '—'}
                        </tspan>
                      </text>
                    );
                  })}
                </g>
              )}
            </svg>

            <table className="sr-only">
              <caption>
                Aura history for {companyA.name} vs {companyB.name} ({shownRange})
              </caption>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Latest Aura</th>
                </tr>
              </thead>
              <tbody>
                {[companyA, companyB].map(co => {
                  const s = series.find(item => item.companyId === co.id);
                  const latest = s?.points[s.points.length - 1]?.elo ?? co.elo;
                  return (
                    <tr key={co.id}>
                      <td>{co.name}</td>
                      <td>{latest.toFixed(0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
    </section>
  );
}

export function CompareScreen({ slug, state }: { slug: string; state: StoreState }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  const companyIds = useMemo(() => Object.keys(state.companies), [state.companies]);
  const parsed = useMemo(
    () => (state.loaded ? parseCompareSlug(slug, companyIds) : null),
    [slug, state.loaded, companyIds],
  );

  const companyA = parsed ? state.companies[parsed.aId] ?? null : null;
  const companyB = parsed ? state.companies[parsed.bId] ?? null : null;

  const { officesA, officesB, loading: officesLoading } = usePairOffices(
    companyA?.id ?? null,
    companyB?.id ?? null,
  );

  const summary = useMemo(() => {
    if (!companyA || !companyB) return null;
    return computeCompareSummary(companyA, companyB, officesA, officesB);
  }, [companyA, companyB, officesA, officesB]);

  if (!state.loaded) return <CompareSkeleton />;

  if (!companyA || !companyB || !summary) {
    return (
      <div className={styles.page}>
        <section className={`${styles.panel} ${styles.notFound}`}>
          <span className={styles.eyebrow}>Invalid Matchup</span>
          <h1 className={styles.notFoundTitle}>Comparison not found</h1>
          <p className={styles.notFoundText}>
            We couldn&apos;t match &ldquo;{slug}&rdquo; to two distinct companies on TierBoard.
            Pick any two companies from the comparison arena to generate a head-to-head view.
          </p>
          <div className={styles.notFoundActions}>
            <Link href="/compare" className={styles.primaryBtn}>
              Open comparison picker
            </Link>
            <Link href="/board" className={styles.ghostBtn}>
              Browse leaderboard
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const handleSwap = () => {
    router.push(`/compare/${buildCompareSlug(companyB.id, companyA.id)}`);
  };

  const handleCopy = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.clipboard && url) {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      // Clipboard may be restricted in headless/non-secure contexts; still show confirmation
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const colorA = lineColor(companyA.id);
  const colorB = lineColor(companyB.id);

  const rankedA = isRanked(companyA) && companyA.rank != null;
  const rankedB = isRanked(companyB) && companyB.rank != null;
  const betterRankA = rankedA && rankedB && companyA.rank! < companyB.rank!;
  const betterRankB = rankedA && rankedB && companyB.rank! < companyA.rank!;
  const higherEloA = companyA.elo > companyB.elo;
  const higherEloB = companyB.elo > companyA.elo;

  const hqSetA = new Set(officesA.filter(o => o.is_hq).map(o => o.city.trim().toLowerCase()));
  const hqSetB = new Set(officesB.filter(o => o.is_hq).map(o => o.city.trim().toLowerCase()));

  const favorite =
    summary.favoriteId === companyA.id
      ? companyA
      : summary.favoriteId === companyB.id
        ? companyB
        : null;

  const verdictParts: string[] = [];
  if (favorite) {
    verdictParts.push(`Favors ${favorite.name}`);
    verdictParts.push(`+${summary.absEloGap} Aura`);
    if (summary.rankGap != null && summary.rankGap > 0) {
      verdictParts.push(`${summary.rankGap} ${summary.rankGap === 1 ? 'rank' : 'ranks'} apart`);
    }
  } else {
    verdictParts.push('Dead-even matchup');
  }

  return (
    <div className={styles.page}>
      {/* Top Toolbar */}
      <div className={styles.toolbar}>
        <Link href="/compare" className={styles.backLink}>
          ← All comparisons
        </Link>
        <div className={styles.toolbarActions}>
          <button type="button" className={styles.ghostBtn} onClick={handleSwap}>
            ⇄ Swap sides
          </button>
          <button
            type="button"
            className={`${styles.ghostBtn} ${copied ? styles.ghostBtnActive : ''}`}
            onClick={handleCopy}
          >
            {copied ? '✓ Copied link' : 'Copy link'}
          </button>
        </div>
      </div>

      {/* Matchup Heading */}
      <header className={styles.matchupHeading}>
        <h1 className={styles.matchupTitle}>
          <span>{companyA.name}</span>{' '}
          <span className={styles.matchupTitleVs}>vs</span>{' '}
          <span>{companyB.name}</span>
        </h1>
        {summary.sharedSectors.length > 0 && (
          <div className={styles.sharedSectors}>
            <span className={styles.sharedSectorsLabel}>Shared</span>
            {summary.sharedSectors.map(sid => (
              <SectorPill key={sid} sectorId={sid} size="sm" />
            ))}
          </div>
        )}
      </header>

      {/* Side-by-Side Collectible Company Cards */}
      <section className={styles.cardsArena} aria-label="Company cards comparison">
        <div className={styles.cardColumn}>
          <CollectibleCompanyCard
            company={companyA}
            variant="detail"
            showTier={true}
            side="left"
          />
          <Link href={`/company/${companyA.id}`} className={styles.profileLink}>
            View {companyA.name} profile ↗
          </Link>
        </div>

        <div className={styles.arenaDivider} aria-hidden="true">
          <span className={styles.arenaLine} />
          <span className={styles.vsPill}>VS</span>
          <span className={styles.arenaLine} />
        </div>

        <div className={styles.cardColumn}>
          <CollectibleCompanyCard
            company={companyB}
            variant="detail"
            showTier={true}
            side="right"
          />
          <Link href={`/company/${companyB.id}`} className={styles.profileLink}>
            View {companyB.name} profile ↗
          </Link>
        </div>
      </section>

      {/* Centered Bradley-Terry Win Probability Bar */}
      <section className={styles.probCard} aria-label="Bradley-Terry win probability">
        <div className={styles.probTop}>
          <span className={styles.probEyebrow}>Bradley-Terry Win Probability</span>
          <span className={styles.probVerdict}>{verdictParts.join(' · ')}</span>
        </div>

        <div className={styles.probSides}>
          <div className={styles.probSide}>
            <span className={`${styles.probPct} ${summary.favoriteId === companyA.id ? styles.probPctFav : ''}`}>
              {summary.winPctA}%
            </span>
            <span className={styles.probCoName}>{companyA.name}</span>
          </div>
          <div className={`${styles.probSide} ${styles.probSideRight}`}>
            <span className={`${styles.probPct} ${summary.favoriteId === companyB.id ? styles.probPctFav : ''}`}>
              {summary.winPctB}%
            </span>
            <span className={styles.probCoName}>{companyB.name}</span>
          </div>
        </div>

        <div
          className={styles.probTrack}
          role="img"
          aria-label={`${companyA.name} ${summary.winPctA}% vs ${companyB.name} ${summary.winPctB}%`}
        >
          <div
            className={styles.probFillLeft}
            style={{ width: `${summary.winPctA}%`, background: colorA }}
          />
          <div
            className={styles.probFillRight}
            style={{ width: `${summary.winPctB}%`, background: colorB }}
          />
          <span className={styles.probMidTick} aria-hidden="true" />
        </div>

        <div className={styles.probFoot}>
          <span>
            Derived from the live pairwise Prestige Index (scale 120).{' '}
            <Link href="/methodology">How rankings work</Link>
          </span>
          {summary.foundedDiff != null && (
            <span className={styles.specMono}>
              Founded {summary.foundedDiff} {summary.foundedDiff === 1 ? 'yr' : 'yrs'} apart
            </span>
          )}
        </div>
      </section>

      {/* Side-by-Side Spec Table */}
      <section className={styles.panel} aria-label="Side-by-side company specifications">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Side-by-Side Specs</h2>
          <span className={styles.sectionMeta}>11 dimensions</span>
        </div>

        <div className={styles.specTable} role="table" aria-label="Company specs comparison">
          {/* Header Row */}
          <div className={`${styles.specRow} ${styles.specHead}`} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="columnheader">
              Metric
            </div>
            <div className={styles.specCell} role="columnheader">
              <div className={styles.specHeadCompany}>
                <Logo company={companyA} size={20} />
                <span className={styles.specHeadCompanyName}>{companyA.name}</span>
              </div>
            </div>
            <div className={styles.specCell} role="columnheader">
              <div className={styles.specHeadCompany}>
                <Logo company={companyB} size={20} />
                <span className={styles.specHeadCompanyName}>{companyB.name}</span>
              </div>
            </div>
          </div>

          {/* 1. Rank */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              Rank
            </div>
            <div className={`${styles.specCell} ${styles.specMono} ${betterRankA ? styles.specLeader : ''}`} role="cell">
              {rankedA ? (
                <>
                  <TierEmblem tier={tierFor(companyA.rank!)} size={20} />
                  <span>#{companyA.rank}</span>
                </>
              ) : (
                <span className={styles.specMuted}>Unranked</span>
              )}
            </div>
            <div className={`${styles.specCell} ${styles.specMono} ${betterRankB ? styles.specLeader : ''}`} role="cell">
              {rankedB ? (
                <>
                  <TierEmblem tier={tierFor(companyB.rank!)} size={20} />
                  <span>#{companyB.rank}</span>
                </>
              ) : (
                <span className={styles.specMuted}>Unranked</span>
              )}
            </div>
          </div>

          {/* 2. Aura */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              Aura
            </div>
            <div className={`${styles.specCell} ${styles.specMono} ${higherEloA ? styles.specLeader : ''}`} role="cell">
              {Math.round(companyA.elo).toLocaleString('en-US')}
            </div>
            <div className={`${styles.specCell} ${styles.specMono} ${higherEloB ? styles.specLeader : ''}`} role="cell">
              {Math.round(companyB.elo).toLocaleString('en-US')}
            </div>
          </div>

          {/* 3. 24h */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              24h
            </div>
            <div className={styles.specCell} role="cell">
              <TrendArrow value={companyA.delta24h} />
            </div>
            <div className={styles.specCell} role="cell">
              <TrendArrow value={companyB.delta24h} />
            </div>
          </div>

          {/* 4. Stage */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              Stage
            </div>
            <div className={styles.specCell} role="cell">
              {companyA.stage ?? <span className={styles.specMuted}>—</span>}
            </div>
            <div className={styles.specCell} role="cell">
              {companyB.stage ?? <span className={styles.specMuted}>—</span>}
            </div>
          </div>

          {/* 5. Valuation */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              Valuation
            </div>
            <div className={`${styles.specCell} ${styles.specMono}`} role="cell">
              {companyA.valuation ?? <span className={styles.specMuted}>—</span>}
            </div>
            <div className={`${styles.specCell} ${styles.specMono}`} role="cell">
              {companyB.valuation ?? <span className={styles.specMuted}>—</span>}
            </div>
          </div>

          {/* 6. Team Size */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              Team Size
            </div>
            <div className={`${styles.specCell} ${styles.specMono}`} role="cell">
              {formatTeamSize(companyA)}
            </div>
            <div className={`${styles.specCell} ${styles.specMono}`} role="cell">
              {formatTeamSize(companyB)}
            </div>
          </div>

          {/* 7. Work Policy */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              Work Policy
            </div>
            <div className={styles.specCell} role="cell">
              {companyA.workPolicy ?? <span className={styles.specMuted}>—</span>}
            </div>
            <div className={styles.specCell} role="cell">
              {companyB.workPolicy ?? <span className={styles.specMuted}>—</span>}
            </div>
          </div>

          {/* 8. Founded */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              Founded
            </div>
            <div className={`${styles.specCell} ${styles.specMono}`} role="cell">
              {companyA.foundedYear != null ? companyA.foundedYear : <span className={styles.specMuted}>—</span>}
            </div>
            <div className={`${styles.specCell} ${styles.specMono}`} role="cell">
              {companyB.foundedYear != null ? companyB.foundedYear : <span className={styles.specMuted}>—</span>}
            </div>
          </div>

          {/* 9. HQ */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              HQ
            </div>
            <div className={styles.specCell} role="cell">
              {companyA.hqCity ?? <span className={styles.specMuted}>—</span>}
            </div>
            <div className={styles.specCell} role="cell">
              {companyB.hqCity ?? <span className={styles.specMuted}>—</span>}
            </div>
          </div>

          {/* 10. Core Focus */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              Core Focus
            </div>
            <div className={styles.specCell} role="cell">
              {companyA.coreFocus && companyA.coreFocus.length > 0 ? (
                <div className={styles.focusList}>
                  {companyA.coreFocus.map(tag => (
                    <span key={tag} className={styles.focusTag}>
                      {tag}
                    </span>
                  ))}
                </div>
              ) : (
                <span className={styles.specMuted}>—</span>
              )}
            </div>
            <div className={styles.specCell} role="cell">
              {companyB.coreFocus && companyB.coreFocus.length > 0 ? (
                <div className={styles.focusList}>
                  {companyB.coreFocus.map(tag => (
                    <span key={tag} className={styles.focusTag}>
                      {tag}
                    </span>
                  ))}
                </div>
              ) : (
                <span className={styles.specMuted}>—</span>
              )}
            </div>
          </div>

          {/* 11. Funding */}
          <div className={styles.specRow} role="row">
            <div className={`${styles.specCell} ${styles.specLabelCell}`} role="rowheader">
              Funding
            </div>
            <div className={`${styles.specCell} ${styles.specFunding}`} role="cell">
              {companyA.fundingSummary ?? <span className={styles.specMuted}>—</span>}
            </div>
            <div className={`${styles.specCell} ${styles.specFunding}`} role="cell">
              {companyB.fundingSummary ?? <span className={styles.specMuted}>—</span>}
            </div>
          </div>
        </div>
      </section>

      {/* Dual-Line Aura History Chart */}
      <DualAuraChart companyA={companyA} companyB={companyB} />

      {/* Office Footprint (Shared & Unique Office Hubs) */}
      <section className={styles.panel} aria-label="Office hubs comparison">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Office Hubs</h2>
          {!officesLoading && (
            <span className={styles.sectionMeta}>
              {summary.sharedOfficeCities.length} shared · {officesA.length} vs {officesB.length} total
            </span>
          )}
        </div>

        {officesLoading ? (
          <div className="skeleton" style={{ height: 96, width: '100%' }} />
        ) : (
          <div className={styles.officeGroups}>
            <div className={styles.officeBlock}>
              <span className={styles.officeBlockLabel}>Shared Office Hubs</span>
              {summary.sharedOfficeCities.length > 0 ? (
                <div className={styles.officeChips}>
                  {summary.sharedOfficeCities.map(city => (
                    <span key={city} className={`${styles.officeChip} ${styles.officeChipShared}`}>
                      {city}
                    </span>
                  ))}
                </div>
              ) : (
                <span className={styles.officeEmpty}>No overlapping office cities listed.</span>
              )}
            </div>

            <div className={styles.officeUniqueGrid}>
              <div className={styles.officeBlock}>
                <span className={styles.officeBlockLabel}>{companyA.name} unique hubs</span>
                {summary.uniqueOfficesA.length > 0 ? (
                  <div className={styles.officeChips}>
                    {summary.uniqueOfficesA.map(city => (
                      <span key={city} className={styles.officeChip}>
                        {city}
                        {hqSetA.has(city.toLowerCase()) && <span className={styles.hqBadge}>HQ</span>}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className={styles.officeEmpty}>All listed offices overlap with {companyB.name}.</span>
                )}
              </div>

              <div className={styles.officeBlock}>
                <span className={styles.officeBlockLabel}>{companyB.name} unique hubs</span>
                {summary.uniqueOfficesB.length > 0 ? (
                  <div className={styles.officeChips}>
                    {summary.uniqueOfficesB.map(city => (
                      <span key={city} className={styles.officeChip}>
                        {city}
                        {hqSetB.has(city.toLowerCase()) && <span className={styles.hqBadge}>HQ</span>}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className={styles.officeEmpty}>All listed offices overlap with {companyA.name}.</span>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
