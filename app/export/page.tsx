import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ExportStudioScreen } from '@/components/export/ExportStudioScreen';

export const metadata: Metadata = {
  title: 'Dataset Studio & Export',
  description:
    'Filter TierBoard prestige rankings, pick custom columns, and export permalinked CSV, TSV, Markdown, JSON, and NDJSON snapshots directly in your browser.',
  alternates: {
    canonical: '/export',
  },
  openGraph: {
    title: 'Dataset Studio & Export | TierBoard',
    description:
      'Filter TierBoard prestige rankings, pick custom columns, and export clean CSV, TSV, Markdown, JSON, and NDJSON datasets.',
    url: '/export',
  },
};

export default function ExportPage() {
  return (
    <Suspense fallback={null}>
      <ExportStudioScreen />
    </Suspense>
  );
}
