import type { Metadata } from 'next';
import { DailyScreen } from '@/components/daily/DailyScreen';

export const metadata: Metadata = {
  title: 'Daily Rivalry',
  description:
    'One deterministic head-to-head tech prestige matchup every UTC day. Vote blind, see the Bradley-Terry model verdict, and build your daily streak.',
  alternates: {
    canonical: '/daily',
  },
  openGraph: {
    title: 'Daily Rivalry | TierBoard',
    description:
      'One deterministic head-to-head tech prestige matchup every UTC day. Vote blind, see the model verdict, and build your daily streak.',
    url: '/daily',
  },
};

export default function DailyPage() {
  return <DailyScreen />;
}
