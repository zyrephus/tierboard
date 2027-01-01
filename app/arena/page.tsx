'use client';

import { ArenaHub } from '@/components/arena/ArenaHub';
import { useShell } from '@/components/Shell';

export default function ArenaPage() {
  const { state } = useShell();
  return <ArenaHub state={state} />;
}
