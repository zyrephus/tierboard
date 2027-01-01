import { Suspense } from 'react';
import type { Metadata } from 'next';
import { CareerScreen } from '@/components/career/CareerScreen';

export const metadata: Metadata = {
  title: 'Career Path & Resume Aura Grader',
  description:
    'Grade your chronological tech career path against TierBoard prestige rankings, simulate your next offer delta, and export a 1200×630 PNG Career Passport.',
  alternates: {
    canonical: '/career',
  },
  openGraph: {
    title: 'Career Path & Resume Aura Grader | TierBoard',
    description:
      'Score your chronological tech career trajectory against live community prestige rankings and export a shareable 1200×630 Career Passport.',
    url: '/career',
    type: 'website',
  },
};

export default function CareerPage() {
  return (
    <Suspense fallback={null}>
      <CareerScreen />
    </Suspense>
  );
}
