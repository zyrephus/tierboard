import type { Metadata } from 'next';
import { BadgesScreen } from '@/components/badges/BadgesScreen';

export const metadata: Metadata = {
  title: 'Embeddable Badges',
  description:
    'Generate live SVG prestige badges for GitHub READMEs, career pages, and docs — powered by TierBoard real-time rankings.',
  alternates: {
    canonical: '/badges',
  },
};

export default function BadgesPage() {
  return <BadgesScreen />;
}
