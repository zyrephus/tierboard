'use client';

import { use } from 'react';
import { CompareScreen } from '@/components/compare/CompareScreen';
import { useShell } from '@/components/Shell';

export default function CompareSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const { state } = useShell();
  return <CompareScreen slug={slug} state={state} />;
}
