import type { Metadata } from 'next';
import { DevelopersScreen } from '@/components/developers/DevelopersScreen';

export const metadata: Metadata = {
  title: 'Developers — Public JSON API v1',
  description:
    'Read-only JSON API v1 documentation and interactive explorer for TierBoard tech company prestige rankings.',
  alternates: {
    canonical: '/developers',
  },
};

export default function DevelopersPage() {
  return <DevelopersScreen />;
}
