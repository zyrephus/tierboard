import type { Metadata } from 'next';
import { PulseScreen } from '@/components/pulse/PulseScreen';

export const metadata: Metadata = {
  title: 'Prestige Pulse — Market Movers Digest',
  description:
    'Live deterministic 24-hour tech prestige movers, neck-and-neck rank battles, most divided opinions, and sector heat on TierBoard.',
  alternates: {
    canonical: '/pulse',
  },
};

export default function PulsePage() {
  return <PulseScreen />;
}
