'use client';

import { use } from 'react';
import { ArenaScreen } from '@/components/arena/ArenaScreen';

export default function ArenaModePage({ params }: { params: Promise<{ mode: string }> }) {
  const { mode } = use(params);
  return <ArenaScreen modeId={mode} />;
}
