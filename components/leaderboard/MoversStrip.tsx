'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { TrendArrow } from './TrendArrow';
import type { CompanyState } from '@/lib/types';
import styles from './leaderboard-extras.module.css';

interface MoversStripProps {
  companies: CompanyState[];
}

const MOVER_THRESHOLD = 0.5;
const MAX_MOVERS_PER_GROUP = 3;

export function MoversStrip({ companies }: MoversStripProps) {
  const { risers, fallers } = useMemo(() => {
    const rising = companies
      .filter(c => (c.delta24h || 0) > MOVER_THRESHOLD)
      .sort((a, b) => {
        if (b.delta24h !== a.delta24h) return b.delta24h - a.delta24h;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      })
      .slice(0, MAX_MOVERS_PER_GROUP);

    const falling = companies
      .filter(c => (c.delta24h || 0) < -MOVER_THRESHOLD)
      .sort((a, b) => {
        if (a.delta24h !== b.delta24h) return a.delta24h - b.delta24h;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      })
      .slice(0, MAX_MOVERS_PER_GROUP);

    return { risers: rising, fallers: falling };
  }, [companies]);

  if (risers.length === 0 && fallers.length === 0) {
    return null;
  }

  const singleGroup = risers.length === 0 || fallers.length === 0;

  return (
    <section
      className={`${styles.moversStrip} ${singleGroup ? styles.moversStripSingle : ''}`}
      aria-label="Top movers in the last 24 hours"
      data-testid="movers-strip"
    >
      {risers.length > 0 && (
        <div className={styles.moversGroup} data-testid="movers-risers">
          <div className={styles.moversHead}>
            <span className={styles.moversTitle}>
              <span className={`${styles.moversDot} ${styles.moversDotUp}`} aria-hidden="true" />
              Top Risers (24h)
            </span>
          </div>
          <div className={styles.moversList}>
            {risers.map(c => (
              <Link
                key={c.id}
                href={`/company/${c.id}`}
                className={styles.moverChip}
                title={`${c.name} (${c.delta24h > 0 ? '+' : ''}${c.delta24h.toFixed(1)})`}
              >
                <Logo company={c} size={20} />
                <span className={styles.moverName}>{c.name}</span>
                <span className={styles.moverTrend}>
                  <TrendArrow value={c.delta24h} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {fallers.length > 0 && (
        <div className={styles.moversGroup} data-testid="movers-fallers">
          <div className={styles.moversHead}>
            <span className={styles.moversTitle}>
              <span className={`${styles.moversDot} ${styles.moversDotDown}`} aria-hidden="true" />
              Top Fallers (24h)
            </span>
          </div>
          <div className={styles.moversList}>
            {fallers.map(c => (
              <Link
                key={c.id}
                href={`/company/${c.id}`}
                className={styles.moverChip}
                title={`${c.name} (${c.delta24h.toFixed(1)})`}
              >
                <Logo company={c} size={20} />
                <span className={styles.moverName}>{c.name}</span>
                <span className={styles.moverTrend}>
                  <TrendArrow value={c.delta24h} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
