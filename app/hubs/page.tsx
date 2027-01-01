import type { Metadata } from 'next';
import { HubsScreen } from '@/components/hubs/HubsScreen';

export const metadata: Metadata = {
  title: 'Global Tech Hubs',
  description:
    'Explore global tech hubs, company headquarters, and engineering offices worldwide ranked by TierBoard Aura.',
};

export default function HubsPage() {
  return <HubsScreen />;
}
