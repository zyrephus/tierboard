'use client';

import { useMemo, useState } from 'react';
import {
  DEFAULT_HALF_LIFE_DAYS,
  DEFAULT_RECENCY_FLOOR,
  RECENCY_FLOOR_DAYS,
  recencyWeight,
} from '@/lib/simulator';
import styles from './simulator.module.css';

const MAX_AGE_DAYS = 180;
const HALF_LIFE_MARKERS = [
  { day: 30, label: '30d · 0.50' },
  { day: 60, label: '60d · 0.25' },
  { day: 90, label: '90d · 0.125' },
];
const QUICK_DAYS = [0, 30, 60, 90, 130, 180];

export function RecencyCurve() {
  const [ageDays, setAgeDays] = useState(45);

  const weight = recencyWeight(ageDays);
  const floorActive = ageDays >= RECENCY_FLOOR_DAYS;
  const votesEquivalent = Math.round((1 / weight) * 10) / 10;

  // SVG dimensions
  const svgW = 760;
  const svgH = 232;
  const padL = 48;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const xForDay = (day: number) => padL + (day / MAX_AGE_DAYS) * plotW;
  const yForWeight = (w: number) => padT + plotH * (1 - w);

  const { curvePath, areaPath } = useMemo(() => {
    const sampleDays: number[] = [];
    for (let d = 0; d <= MAX_AGE_DAYS; d += 2) {
      sampleDays.push(d);
    }
    sampleDays.push(RECENCY_FLOOR_DAYS);
    sampleDays.sort((a, b) => a - b);

    const coords = sampleDays.map(d => [xForDay(d), yForWeight(recencyWeight(d))] as const);
    const line = coords
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${xForDay(MAX_AGE_DAYS).toFixed(1)},${yForWeight(0).toFixed(1)} L${xForDay(0).toFixed(1)},${yForWeight(0).toFixed(1)} Z`;
    return { curvePath: line, areaPath: area };
  }, []);

  const activeX = xForDay(ageDays);
  const activeY = yForWeight(weight);
  const floorX = xForDay(RECENCY_FLOOR_DAYS);
  const floorY = yForWeight(DEFAULT_RECENCY_FLOOR);

  return (
    <section id="recency-decay" className={styles.section} aria-labelledby="sec-03-title">
      <div className={styles.sectionHeader}>
        <div className={styles.sectionHeadingGroup}>
          <div className={styles.sectionNum}>03</div>
          <h2 id="sec-03-title" className={styles.sectionTitle}>
            30-Day Recency Decay Explorer
          </h2>
          <p className={styles.sectionDesc}>
            Every vote enters the global Bradley-Terry solver with an age-based weight that
            halves every <strong>{DEFAULT_HALF_LIFE_DAYS} days</strong> and bottoms out at a{' '}
            <span className={styles.monoInline}>{DEFAULT_RECENCY_FLOOR}</span> floor at{' '}
            <span className={styles.monoInline}>~{RECENCY_FLOOR_DAYS.toFixed(1)} days</span> so
            quieter companies stay anchored.
          </p>
        </div>
        <span className={styles.formulaPill}>w(t) = max(0.05, 2^(−t / 30))</span>
      </div>

      <div className={`${styles.panel} ${styles.panelStack}`}>
        <div className={styles.recencyControls}>
          <div className={styles.sliderRow}>
            <label htmlFor="recency-age-slider" className={styles.sliderLabel}>
              Vote age: {ageDays} {ageDays === 1 ? 'day' : 'days'}
            </label>
            <input
              id="recency-age-slider"
              data-testid="recency-age-slider"
              type="range"
              min={0}
              max={MAX_AGE_DAYS}
              step={1}
              value={ageDays}
              onChange={e => setAgeDays(Number(e.target.value))}
              className={styles.rangeInput}
              aria-label="Vote age in days"
            />
          </div>

          <div className={styles.pillGroup} role="group" aria-label="Quick vote age presets">
            {QUICK_DAYS.map(day => (
              <button
                key={day}
                type="button"
                className={`${styles.pill} ${ageDays === day ? styles.pillActive : ''}`}
                onClick={() => setAgeDays(day)}
              >
                {day === 0
                  ? 'Today (0d)'
                  : day === 30
                    ? '30d Half-life'
                    : day === 130
                      ? 'Floor (130d)'
                      : `${day}d`}
              </button>
            ))}
          </div>
        </div>

        {/* Live Telemetry Readouts */}
        <div className={styles.recencyStats}>
          <div className={`${styles.statCard} ${styles.statCardAccent}`}>
            <div
              className={`${styles.statValue} ${styles.statValueAccent}`}
              data-testid="recency-weight-readout"
            >
              {weight.toFixed(3)}
            </div>
            <div className={styles.statLabel}>Effective Weight</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{ageDays}d</div>
            <div className={styles.statLabel}>Vote Age</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{(weight * 100).toFixed(1)}%</div>
            <div className={styles.statLabel}>Of Fresh Vote</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>
              {floorActive ? '0.05 Floor' : `${votesEquivalent.toFixed(1)}×`}
            </div>
            <div className={styles.statLabel}>
              {floorActive ? 'Decay Clamped' : 'Votes = 1 Fresh'}
            </div>
          </div>
        </div>

        {/* Decay Curve SVG */}
        <div className={styles.subPanel}>
          <div className={styles.svgWrap}>
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className={styles.svgChart}
              role="img"
              data-testid="recency-curve-svg"
              aria-label={`Recency decay curve: at ${ageDays} days, effective weight is ${weight.toFixed(3)}`}
            >
              {/* Horizontal gridlines */}
              {[1, 0.75, 0.5, 0.25, 0].map(tick => {
                const y = yForWeight(tick);
                return (
                  <g key={tick}>
                    <line x1={padL} x2={svgW - padR} y1={y} y2={y} className={styles.svgGrid} />
                    <text
                      x={padL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className={styles.svgAxisLabel}
                    >
                      {tick.toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {/* 0.05 Floor dashed reference line */}
              <line
                x1={padL}
                x2={svgW - padR}
                y1={floorY}
                y2={floorY}
                stroke="var(--amber)"
                strokeWidth={1.25}
                strokeDasharray="4 3"
              />

              {/* Area under curve */}
              <path d={areaPath} fill="var(--accent-bg)" opacity={0.75} />

              {/* Half-life vertical markers (30d, 60d, 90d) */}
              {HALF_LIFE_MARKERS.map(m => {
                const mx = xForDay(m.day);
                const my = yForWeight(recencyWeight(m.day));
                const hideLabel = Math.abs(ageDays - m.day) <= 10;
                return (
                  <g key={m.day}>
                    <line
                      x1={mx}
                      x2={mx}
                      y1={my}
                      y2={yForWeight(0)}
                      stroke="var(--border-strong)"
                      strokeWidth={1}
                      strokeDasharray="2 3"
                    />
                    <circle cx={mx} cy={my} r={3} fill="var(--bg-elev)" stroke="var(--accent)" strokeWidth={1.5} />
                    {!hideLabel && (
                      <text
                        x={mx + 6}
                        y={my - 7}
                        className={styles.svgAxisLabel}
                      >
                        {m.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Floor knee callout at ~129.7d */}
              <line
                x1={floorX}
                x2={floorX}
                y1={padT + 14}
                y2={yForWeight(0)}
                stroke="var(--amber)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <circle cx={floorX} cy={floorY} r={3.5} fill="var(--amber)" />
              <text
                x={floorX + 5}
                y={floorY - 9}
                className={styles.svgDataLabel}
                fill="var(--amber)"
              >
                0.05 floor @ ~129.7d
              </text>

              {/* Main curve */}
              <path
                d={curvePath}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2.25}
                strokeLinejoin="round"
              />

              {/* Active cursor crosshair + dot */}
              <line
                x1={activeX}
                x2={activeX}
                y1={padT}
                y2={yForWeight(0)}
                stroke="var(--text)"
                strokeWidth={1}
                strokeDasharray="2 2"
                opacity={0.45}
              />
              <circle
                cx={activeX}
                cy={activeY}
                r={5.5}
                fill="var(--accent)"
                stroke="var(--bg-elev)"
                strokeWidth={2}
              />

              {/* Active badge */}
              <g
                transform={`translate(${Math.min(
                  svgW - padR - 118,
                  Math.max(padL + 6, activeX + 10),
                )}, ${Math.max(padT + 2, activeY - 26)})`}
              >
                <rect
                  width={112}
                  height={22}
                  rx={4}
                  fill="var(--bg-elev)"
                  stroke="var(--border-strong)"
                  strokeWidth={1}
                />
                <text
                  x={56}
                  y={14.5}
                  textAnchor="middle"
                  className={styles.svgDataLabel}
                  fill="var(--text)"
                >
                  {ageDays}d → {weight.toFixed(3)}
                </text>
              </g>

              {/* X-axis day ticks */}
              {[0, 30, 60, 90, 120, 150, 180].map(day => (
                <text
                  key={day}
                  x={xForDay(day)}
                  y={svgH - 10}
                  textAnchor="middle"
                  className={styles.svgAxisLabel}
                >
                  {day}d
                </text>
              ))}
            </svg>
          </div>
        </div>

        <div className={styles.callout}>
          <span className={styles.calloutTag}>FLOOR INVARIANT</span>
          <span>
            At <span className={styles.monoInline}>t ≈ 129.7 days</span>,{' '}
            <span className={styles.monoInline}>2^(−t / 30)</span> crosses{' '}
            <span className={styles.monoInline}>0.05</span>. Votes older than 130 days retain a
            permanent <span className={styles.monoInline}>5%</span> weight so low-traffic
            companies never drift into unranked noise.
          </span>
        </div>
      </div>
    </section>
  );
}
