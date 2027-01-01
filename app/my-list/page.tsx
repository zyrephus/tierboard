import type { Metadata } from 'next';
import { MyListScreen } from '@/components/mylist/MyListScreen';

export const metadata: Metadata = {
  title: 'My Tier List',
  description:
    'Your personal S–D tech company tier list, crowd agreement score, and shareable PNG taste card built from your local head-to-head votes.',
  robots: {
    index: false,
    follow: true,
  },
};

export default function MyListPage() {
  return <MyListScreen />;
}
