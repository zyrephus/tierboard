import { useId } from 'react';
import type { Tier } from '@/lib/tier';

// One uniform rounded-square silhouette for every tier; only the finish changes.
// [hue, chroma] for the OKLCH enamel gradient.
const FINISH: Record<Tier, [number, number]> = {
  S: [18, 0.13],   // rose-gold / coral
  A: [70, 0.12],   // amber
  B: [265, 0.12],  // indigo
  C: [160, 0.09],  // muted emerald
  D: [245, 0.025], // cool slate
  F: [0, 0.004],   // graphite
};

export function TierEmblem({ tier, size = 20, className }: { tier: Tier; size?: number; className?: string }) {
  const [h, c] = FINISH[tier];
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const body = `te-b-${uid}`;
  const shine = `te-s-${uid}`;
  const label = `Tier ${tier}`;
  return (
    <svg
      className={`tier-emblem tier-emblem-${tier}${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={label}
      focusable="false"
      shapeRendering="geometricPrecision"
    >
      <title>{label}</title>
      <defs>
        <linearGradient id={body} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`oklch(0.93 ${c * 0.55} ${h})`} />
          <stop offset="1" stopColor={`oklch(0.78 ${c} ${h})`} />
        </linearGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={tier === 'S' ? 0.7 : 0.5} />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="22" height="22" rx="5.5" fill={`url(#${body})`} stroke={`oklch(0.55 ${c} ${h})`} strokeWidth="1" />
      <rect x="2.6" y="2.6" width="18.8" height="18.8" rx="4" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="0.8" />
      <path d="M2.6 8.5 V7 A4.4 4.4 0 0 1 7 2.6 H17 A4.4 4.4 0 0 1 21.4 7 V8.5 C16 10.8 8 10.8 2.6 8.5 Z" fill={`url(#${shine})`} />
      <text
        x="12"
        y="12.4"
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="var(--font-mono), ui-monospace, monospace"
        fontWeight="700"
        fontSize="12"
        fill={`oklch(0.3 ${c} ${h})`}
        aria-hidden="true"
      >
        {tier}
      </text>
    </svg>
  );
}

export const TierBadge = TierEmblem;