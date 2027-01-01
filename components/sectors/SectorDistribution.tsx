'use client';

interface SectorDistributionProps {
  minElo: number | null;
  p25: number | null;
  medianElo: number | null;
  p75: number | null;
  maxElo: number | null;
  globalMinElo: number;
  globalMaxElo: number;
  globalMedianElo: number | null;
  accentFg: string;
  accentTint: string;
  sectorLabel: string;
}

const SVG_W = 220;
const SVG_H = 26;
const PAD_X = 8;
const TRACK_Y = 13;
const BOX_H = 11;
const MEDIAN_H = 16;
const CAP_H = 7;

function mapX(elo: number, min: number, max: number): number {
  const span = max - min;
  if (span <= 0) return SVG_W / 2;
  const clamped = Math.max(0, Math.min(1, (elo - min) / span));
  return PAD_X + clamped * (SVG_W - PAD_X * 2);
}

/**
 * Inline editorial SVG box-and-whisker distribution plotted on the shared
 * global [globalMinElo, globalMaxElo] axis so sectors compare visually at a glance.
 */
export function SectorDistribution({
  minElo,
  p25,
  medianElo,
  p75,
  maxElo,
  globalMinElo,
  globalMaxElo,
  globalMedianElo,
  accentFg,
  accentTint,
  sectorLabel,
}: SectorDistributionProps) {
  const hasData =
    minElo !== null &&
    p25 !== null &&
    medianElo !== null &&
    p75 !== null &&
    maxElo !== null;

  const globalMedX =
    globalMedianElo !== null
      ? mapX(globalMedianElo, globalMinElo, globalMaxElo)
      : null;

  if (!hasData) {
    return (
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        width="100%"
        height={SVG_H}
        role="img"
        aria-label={`${sectorLabel}: no ranked companies`}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <line
          x1={PAD_X}
          y1={TRACK_Y}
          x2={SVG_W - PAD_X}
          y2={TRACK_Y}
          stroke="var(--border)"
          strokeWidth={1}
          strokeDasharray="2 3"
        />
      </svg>
    );
  }

  const xMin = mapX(minElo, globalMinElo, globalMaxElo);
  const xP25 = mapX(p25, globalMinElo, globalMaxElo);
  const xMed = mapX(medianElo, globalMinElo, globalMaxElo);
  const xP75 = mapX(p75, globalMinElo, globalMaxElo);
  const xMax = mapX(maxElo, globalMinElo, globalMaxElo);

  const boxWidth = Math.max(0, xP75 - xP25);
  const isPoint = maxElo - minElo < 0.5;

  const ariaLabel = `${sectorLabel} Aura distribution: min ${Math.round(minElo)}, P25 ${Math.round(p25)}, median ${Math.round(medianElo)}, P75 ${Math.round(p75)}, max ${Math.round(maxElo)}`;

  return (
    <svg
      viewBox={`0 0 ${SVG_W} ${SVG_H}`}
      width="100%"
      height={SVG_H}
      role="img"
      aria-label={ariaLabel}
      style={{ display: 'block', overflow: 'visible' }}
    >
      {/* Shared baseline rail */}
      <line
        x1={PAD_X}
        y1={TRACK_Y}
        x2={SVG_W - PAD_X}
        y2={TRACK_Y}
        stroke="var(--border)"
        strokeWidth={1}
      />

      {/* Global median reference tick */}
      {globalMedX !== null && (
        <line
          x1={globalMedX}
          y1={3}
          x2={globalMedX}
          y2={SVG_H - 3}
          stroke="var(--border-strong)"
          strokeWidth={1}
          strokeDasharray="2 2"
        />
      )}

      {!isPoint && (
        <>
          {/* Min-to-Max whisker */}
          <line
            x1={xMin}
            y1={TRACK_Y}
            x2={xMax}
            y2={TRACK_Y}
            stroke="var(--text-dim)"
            strokeWidth={1.25}
          />
          {/* Min / Max whisker end-caps */}
          <line
            x1={xMin}
            y1={TRACK_Y - CAP_H / 2}
            x2={xMin}
            y2={TRACK_Y + CAP_H / 2}
            stroke="var(--text-dim)"
            strokeWidth={1.25}
          />
          <line
            x1={xMax}
            y1={TRACK_Y - CAP_H / 2}
            x2={xMax}
            y2={TRACK_Y + CAP_H / 2}
            stroke="var(--text-dim)"
            strokeWidth={1.25}
          />
        </>
      )}

      {/* Interquartile range box (P25–P75) */}
      {boxWidth >= 2 ? (
        <rect
          x={xP25}
          y={TRACK_Y - BOX_H / 2}
          width={boxWidth}
          height={BOX_H}
          rx={2.5}
          fill={accentTint}
          stroke={accentFg}
          strokeWidth={1.15}
        />
      ) : (
        <circle
          cx={xMed}
          cy={TRACK_Y}
          r={4}
          fill={accentTint}
          stroke={accentFg}
          strokeWidth={1.25}
        />
      )}

      {/* Median tick */}
      <line
        x1={xMed}
        y1={TRACK_Y - MEDIAN_H / 2}
        x2={xMed}
        y2={TRACK_Y + MEDIAN_H / 2}
        stroke={accentFg}
        strokeWidth={2.25}
        strokeLinecap="round"
      />
    </svg>
  );
}
