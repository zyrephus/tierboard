import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PosterWallScreen } from '@/components/wall/PosterWallScreen';

export const metadata: Metadata = {
  title: 'Tier Poster Wall',
  description:
    'Full-board S–D prestige tier poster wall of ranked tech companies with Spotlight filtering and crisp SVG/PNG poster exports.',
  alternates: {
    canonical: '/wall',
  },
  openGraph: {
    title: 'Tier Poster Wall | TierBoard',
    description:
      'Full-board S–D prestige tier poster wall of ranked tech companies with Spotlight filtering and crisp SVG/PNG poster exports.',
    url: '/wall',
  },
};

export default function WallPage() {
  return (
    <Suspense fallback={null}>
      <PosterWallScreen />
    </Suspense>
  );
}
