import { useId } from 'react';
import type { Tier } from '@/lib/tier';

interface Finish { hue: number; chroma: number; shape: string; inner: string; name: string }

// Geometric silhouettes in a 24x24 viewBox, one per tier.
const FINISH: Record<Tier, Finish> = {
  S: { hue: 25,  chroma: 0.15, name: 'Platinum', shape: 'M12 1.5 L15 5 L20 4.5 L19.5 9.5 L22.5 12 L19.5 14.5 L20 19.5 L15 19 L12 22.5 L9 19 L4 19.5 L4.5 14.5 L1.5 12 L4.5 9.5 L4 4.5 L9 5 Z', inner: 'M12 5 L18.5 12 L12 19 L5.5 12 Z' },
  A: { hue: 60,  chroma: 0.14, name: 'Gold',     shape: 'M12 1.5 L21.5 6 V13 C21.5 17.5 17.5 20.5 12 22.5 C6.5 20.5 2.5 17.5 2.5 13 V6 Z', inner: 'M12 4.5 L18.8 7.7 V13 C18.8 16 16 18.3 12 19.8 C8 18.3 5.2 16 5.2 13 V7.7 Z' },
  B: { hue: 290, chroma: 0.15, name: 'Amethyst', shape: 'M12 1.8 L21 7 V17 L12 22.2 L3 17 V7 Z', inner: 'M12 4.8 L18.4 8.5 V15.5 L12 19.2 L5.6 15.5 V8.5 Z' },
  C: { hue: 145, chroma: 0.14, name: 'Jade',     shape: 'M8 2 H16 L22 8 V16 L16 22 H8 L2 16 V8 Z', inner: 'M8.8 4.8 H15.2 L19.2 8.8 V15.2 L15.2 19.2 H8.8 L4.8 15.2 V8.8 Z' },
  D: { hue: 230, chroma: 0.02, name: 'Steel',    shape: 'M5 2.5 H19 A2.5 2.5 0 0 1 21.5 5 V19 A2.5 2.5 0 0 1 19 21.5 H5 A2.5 2.5 0 0 1 2.5 19 V5 A2.5 2.5 0 0 1 5 2.5 Z', inner: 'M6 5 H18 A1 1 0 0 1 19 6 V18 A1 1 0 0 1 18 19 H6 A1 1 0 0 1 5 18 V6 A1 1 0 0 1 6 5 Z' },
  F: { hue: 0,   chroma: 0.005, name: 'Slate',   shape: 'M12 22 L1.8 4.5 H22.2 Z', inner: 'M12 18.2 L5.2 6.8 H18.8 Z' },
};

export function TierEmblem({ tier, size = 20, className }: { tier: Tier; size?: number; className?: string }) {
  const f = FINISH[tier];
  const uid = useId().replace(/:/g, '');
  const gid = `te-g-${uid}`;
  const label = `Tier ${tier}`;
  const { hue: h, chroma: c } = f;
  const light = `oklch(0.97 ${c * 0.25} ${h})`;
  const mid = `oklch(0.84 ${c * 0.8} ${h})`;
  const dark = `oklch(0.66 ${c} ${h})`;
  const stroke = `oklch(0.5 ${c} ${h})`;
  const ink = `oklch(0.32 ${c} ${h})`;
  const fontSize = tier === 'F' ? 10 : 11;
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
        <linearGradient id={gid} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={light} />
          <stop offset="0.5" stopColor={mid} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
      </defs>
      <path d={f.shape} fill={`url(#${gid})`} stroke={stroke} strokeWidth="1.2" strokeLinejoin="round" />
      <path d={f.inner} fill="none" stroke={light} strokeOpacity="0.75" strokeWidth="0.8" strokeLinejoin="round" />
      <text
        x="12"
        y={tier === 'F' ? 12.6 : 12.2}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="var(--font-mono), ui-monospace, monospace"
        fontWeight="700"
        fontSize={fontSize}
        fill={ink}
        aria-hidden="true"
      >
        {tier}
      </text>
    </svg>
  );
}

export const TierBadge = TierEmblem;
