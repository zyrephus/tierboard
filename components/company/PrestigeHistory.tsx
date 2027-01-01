'use client';

import { useCallback, useId, useMemo, useState } from 'react';
import { useEloHistory, useEarliestSnapshot } from '@/lib/useEloHistory';
import { useTween, type Vectors } from '@/lib/useTween';
import { RANGES, RANGE_DAYS, monotoneSampler, polyPath, fmtTick, type RangeKey } from '@/lib/chart';
import { computeHistoryStats } from '@/lib/company';

const W = 720, H = 204, PAD = { t: 14, r: 12, b: 24, l: 44 };
const PW = W - PAD.l - PAD.r, PH = H - PAD.t - PAD.b;
const N = 128; // samples — a fixed count is what makes the line tweenable
const LINE = 'line', AXIS = '__axis';

// Owned by the page rather than the chart so the page can hold the whole card
// as a skeleton until the history has arrived too.
export function useCompanyHistory(companyId: string) {
  const [range, setRange] = useState<RangeKey>('1W');
  const { series, loading, error } = useEloHistory([companyId], range);
  // Warm/read 3M series in parallel (non-blocking) for 30d momentum readout.
  const longTerm = useEloHistory([companyId], '3M');
  const earliest = useEarliestSnapshot();
  return {
    range,
    setRange,
    series,
    longSeries: longTerm.series,
    loading,
    error,
    earliest,
  };
}

export type CompanyHistory = ReturnType<typeof useCompanyHistory>;

function formatSigned(val: number): string {
  if (Math.abs(val) < 0.05) return '0.0';
  return `${val > 0 ? '+' : ''}${val.toFixed(1)}`;
}

function deltaTone(val: number | null): 'up' | 'down' | 'flat' {
  if (val == null || Math.abs(val) <= 0.5) return 'flat';
  return val > 0 ? 'up' : 'down';
}

export function PrestigeHistory({ history }: { history: CompanyHistory }) {
  const { range, setRange, series, longSeries, loading, error, earliest } = history;
  const points = series[0]?.points ?? [];
  const longPoints = longSeries[0]?.points ?? [];
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const gradId = useId().replace(/:/g, '');

  const available = (r: RangeKey) =>
    earliest == null || RANGE_DAYS[r] === Infinity || Date.now() - earliest >= RANGE_DAYS[r] * 864e5;

  const stats = useMemo(
    () => computeHistoryStats(points, longPoints),
    [points, longPoints],
  );

  // Sampled y at a fixed x grid, plus the y-scale under its own key so the axis
  // labels roll on the same clock as the line — same shape the main chart uses.
  const { targets, span } = useMemo(() => {
    if (points.length < 2) return { targets: {} as Vectors, span: null };
    const ts = points.map(p => p.t), elos = points.map(p => p.elo);
    const [t0, t1] = [Math.min(...ts), Math.max(...ts)];
    const padv = Math.max(4, (Math.max(...elos) - Math.min(...elos)) * 0.15);
    const [lo, hi] = [Math.min(...elos) - padv, Math.max(...elos) + padv];

    const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0 || 1)) * PW;
    const y = (e: number) => PAD.t + (1 - (e - lo) / (hi - lo || 1)) * PH;
    const at = monotoneSampler(points.map(p => ({ x: x(p.t), y: y(p.elo) })));
    const ys = Array.from({ length: N }, (_, i) => at(PAD.l + (i / (N - 1)) * PW));

    return {
      targets: { [LINE]: ys, [AXIS]: [lo, hi] },
      span: { t0, t1, lo, hi, rising: elos[elos.length - 1] >= elos[0] },
    };
  }, [points]);

  const tw = useTween(targets);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!span || points.length < 2) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;
      const svgX = ((e.clientX - rect.left) / rect.width) * W;
      const clampedX = Math.max(PAD.l, Math.min(W - PAD.r, svgX));
      const frac = (clampedX - PAD.l) / PW;
      const targetT = span.t0 + frac * (span.t1 - span.t0);
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < points.length; i++) {
        const d = Math.abs(points[i].t - targetT);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      setHoverIdx(best);
    },
    [points, span],
  );

  const handlePointerLeave = useCallback(() => setHoverIdx(null), []);

  let body;
  if (error) {
    body = <div className="co-chart-empty">History unavailable.</div>;
  } else if (loading) {
    body = <div className="skeleton" style={{ height: H }} />;
  } else if (!span) {
    body = <div className="co-chart-empty">Not enough history in this window yet.</div>;
  } else {
    const ys = tw[LINE] ?? targets[LINE];
    const [lo, hi] = tw[AXIS] ?? targets[AXIS];
    const sampledPts = ys.map((y, i) => ({ x: PAD.l + (i / (N - 1)) * PW, y }));
    const path = polyPath(sampledPts);
    const baselineY = PAD.t + PH;
    const areaPath = `${path}L${(PAD.l + PW).toFixed(2)},${baselineY}L${PAD.l},${baselineY}Z`;

    const activePt = hoverIdx != null ? points[hoverIdx] ?? null : null;
    const hoverX = activePt
      ? PAD.l + ((activePt.t - span.t0) / (span.t1 - span.t0 || 1)) * PW
      : null;
    const hoverY = activePt
      ? PAD.t + (1 - (activePt.elo - lo) / (hi - lo || 1)) * PH
      : null;

    const strokeClass = span.rising ? 'up' : 'down';

    body = (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="co-chart-svg"
        role="img"
        aria-label="Prestige history"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <defs>
          <linearGradient id={`co-area-${gradId}`} x1="0" x2="0" y1="0" y2="1">
            <stop
              offset="0%"
              stopColor={span.rising ? 'var(--green)' : 'var(--red)'}
              stopOpacity="0.14"
            />
            <stop
              offset="100%"
              stopColor={span.rising ? 'var(--green)' : 'var(--red)'}
              stopOpacity="0"
            />
          </linearGradient>
        </defs>
        {[1, 0.5, 0].map(f => {
          const y = PAD.t + (1 - f) * PH;
          return (
            <g key={f}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} className="co-grid" />
              <text x={PAD.l - 6} y={y + 3} className="co-axis" textAnchor="end">
                {Math.round(lo + (hi - lo) * f)}
              </text>
            </g>
          );
        })}
        <text x={PAD.l} y={H - 6} className="co-axis">{fmtTick(span.t0, range)}</text>
        <text x={W - PAD.r} y={H - 6} className="co-axis" textAnchor="end">{fmtTick(span.t1, range)}</text>
        <path d={areaPath} fill={`url(#co-area-${gradId})`} />
        <path d={path} className={`co-line ${strokeClass}`} />
        {activePt && hoverX != null && hoverY != null && (
          <g className="co-chart-hover" pointerEvents="none">
            <line
              x1={hoverX}
              x2={hoverX}
              y1={PAD.t}
              y2={baselineY}
              className="crosshair"
            />
            <circle
              cx={hoverX}
              cy={hoverY}
              r={4}
              className={`co-chart-dot ${strokeClass}`}
            />
            {(() => {
              const tipW = 118;
              const tipH = 34;
              const tipX = hoverX + 10 + tipW > W - PAD.r ? hoverX - tipW - 10 : hoverX + 10;
              const tipY = Math.max(PAD.t, Math.min(baselineY - tipH, hoverY - tipH / 2));
              return (
                <g transform={`translate(${tipX}, ${tipY})`}>
                  <rect width={tipW} height={tipH} rx={5} className="tip" />
                  <text x={8} y={13} className="tip-date">
                    {fmtTick(activePt.t, range)}
                  </text>
                  <text x={8} y={26} className="tip-row" fill="var(--text)" fontWeight={600}>
                    {Math.round(activePt.elo).toLocaleString()} Aura
                  </text>
                </g>
              );
            })()}
          </g>
        )}
      </svg>
    );
  }

  const periodTone = deltaTone(stats.periodChange);
  const m30Tone = deltaTone(stats.momentum30d);

  return (
    <section className="co-section co-history-section">
      <div className="co-chart-head">
        <div className="co-chart-title-group">
          <h2 className="co-section-title">Prestige history</h2>
          {stats.peak != null && (
            <div className="co-history-stats" aria-label="Prestige history statistics">
              <div className="co-hstat">
                <span className="co-hstat-label">Peak Aura</span>
                <span className="co-hstat-val">{Math.round(stats.peak).toLocaleString()}</span>
              </div>
              {stats.periodChange != null && (
                <div className="co-hstat">
                  <span className="co-hstat-label">{range} Change</span>
                  <span className={`co-hstat-val co-hstat-val--${periodTone}`}>
                    {formatSigned(stats.periodChange)}
                  </span>
                </div>
              )}
              {stats.momentum30d != null && (
                <div className="co-hstat">
                  <span className="co-hstat-label">30d Momentum</span>
                  <span className={`co-hstat-val co-hstat-val--${m30Tone}`}>
                    {formatSigned(stats.momentum30d)}
                  </span>
                </div>
              )}
              {stats.low != null && stats.momentum30d == null && (
                <div className="co-hstat">
                  <span className="co-hstat-label">{range} Low</span>
                  <span className="co-hstat-val">{Math.round(stats.low).toLocaleString()}</span>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="co-ranges" role="tablist" aria-label="History timeframe">
          {RANGES.map(r => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={r === range}
              className={`co-range ${r === range ? 'active' : ''}`}
              disabled={!available(r)}
              onClick={() => {
                setHoverIdx(null);
                setRange(r);
              }}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      {body}
    </section>
  );
}
