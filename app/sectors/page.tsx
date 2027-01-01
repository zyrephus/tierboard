import type { Metadata } from 'next';
import { SectorsScreen } from '@/components/sectors/SectorsScreen';

export const metadata: Metadata = {
  title: 'Sector Power Rankings · TierBoard',
  description:
    'Compare tech sectors by average and median Prestige Aura, 24-hour momentum, interquartile spread, and top-ranked leaders.',
};

export default function SectorsPage() {
  return <SectorsScreen />;
}
