import { Suspense } from 'react';
import type { Metadata } from 'next';
import { SimulatorScreen } from '@/components/simulator/SimulatorScreen';

export const metadata: Metadata = {
  title: 'Bradley-Terry & Recency Simulator',
  description:
    'Interactive math lab for TierBoard rankings: run the live Bradley-Terry MM solver, prove order-independence against sequential Elo, explore 30-day recency decay, and calculate live matchup odds.',
};

export default function SimulatorPage() {
  return (
    <Suspense fallback={null}>
      <SimulatorScreen />
    </Suspense>
  );
}
