import type { Tier } from '@/lib/tier';

export interface TierEmblemProps {
  tier: Tier;
  size?: number;
  className?: string;
}

// [hue, chroma] for each tier's OKLCH linear gradient.
const FINISH: Record<Tier, [number, number]> = {
  S: [18, 0.13],   // warm coral / rose
  A: [70, 0.12],   // warm amber
  B: [265, 0.12],  // indigo
  C: [160, 0.09],  // muted emerald
  D: [245, 0.025], // cool slate
  F: [0, 0.004],   // neutral graphite
};

export function TierEmblem({ tier, size = 24, className }: TierEmblemProps) {
  const [h, c] = FINISH[tier];
  const label = `Tier ${tier}`;

  return (
    <span
      className={`tier-emblem tier-emblem-${tier}${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={label}
      title={label}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.23 * 10) / 10,
        fontSize: Math.round(size * 0.52 * 10) / 10,
        background: `linear-gradient(180deg, oklch(0.93 ${c * 0.55} ${h}), oklch(0.78 ${c} ${h}))`,
        color: `oklch(0.28 ${c} ${h})`,
      }}
    >
      <span aria-hidden="true">{tier}</span>
    </span>
  );
}

export const TierBadge = TierEmblem;
