export type Tier = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

export function tierFor(rank: number): Tier {
  if (rank <= 20) return 'S';
  if (rank <= 50) return 'A';
  if (rank <= 100) return 'B';
  if (rank <= 200) return 'C';
  return 'D';
}
