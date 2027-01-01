'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useShell } from '@/components/Shell';
import { Logo } from '@/components/Logo';
import { ComparePicker } from '@/components/compare/ComparePicker';
import { buildCompareSlug, getPopularRivalries } from '@/lib/compare';
import { isRanked } from '@/lib/company';
import { lineColor } from '@/lib/chart';
import styles from '@/components/compare/compare.module.css';

export default function CompareIndexPage() {
  const { state } = useShell();
  const router = useRouter();
  const [aId, setAId] = useState<string | null>(null);
  const [bId, setBId] = useState<string | null>(null);

  const companiesList = useMemo(
    () => Object.values(state.companies).sort((a, b) => b.elo - a.elo),
    [state.companies],
  );

  const rivalries = useMemo(
    () => getPopularRivalries(state.companies, 6),
    [state.companies],
  );

  const isDuplicate = Boolean(aId && bId && aId === bId);
  const canCompare = Boolean(aId && bId && !isDuplicate);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCompare || !aId || !bId) return;
    router.push(`/compare/${buildCompareSlug(aId, bId)}`);
  };

  const handleSwap = () => {
    setAId(bId);
    setBId(aId);
  };

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <span className={styles.eyebrow}>Head-to-Head Arena</span>
        <h1 className={styles.title}>Compare any two companies head-to-head</h1>
        <p className={styles.subtitle}>
          Side-by-side Bradley-Terry win odds, historical Aura trajectories, company specs, and global office overlap.
        </p>
      </header>

      <section className={styles.panel} aria-label="Build a company comparison">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Select Matchup</h2>
          {state.loaded && (
            <span className={styles.sectionMeta}>{companiesList.length} companies indexed</span>
          )}
        </div>

        {!state.loaded ? (
          <div className={styles.builderGrid} aria-hidden="true">
            <div className="skeleton" style={{ height: 64, borderRadius: 8 }} />
            <div className="skeleton" style={{ width: 44, height: 28, borderRadius: 999 }} />
            <div className="skeleton" style={{ height: 64, borderRadius: 8 }} />
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className={styles.builderGrid}>
              <ComparePicker
                id="compare-company-a"
                label="Company A"
                companies={companiesList}
                selectedId={aId}
                excludeId={bId}
                onSelect={setAId}
                placeholder="Search first company (e.g. OpenAI)"
              />

              <div className={styles.builderVs}>
                <span className={styles.vsPill}>VS</span>
              </div>

              <ComparePicker
                id="compare-company-b"
                label="Company B"
                companies={companiesList}
                selectedId={bId}
                excludeId={aId}
                onSelect={setBId}
                placeholder="Search second company (e.g. Anthropic)"
              />
            </div>

            <div className={styles.builderActions}>
              <p className={`${styles.builderHint} ${isDuplicate ? styles.builderHintWarn : ''}`}>
                {isDuplicate
                  ? 'Select two different companies to compare.'
                  : canCompare
                    ? `Ready: /compare/${buildCompareSlug(aId!, bId!)}`
                    : 'Choose two companies above or jump into a rivalry below.'}
              </p>

              <div className={styles.toolbarActions}>
                {(aId || bId) && (
                  <button type="button" className={styles.ghostBtn} onClick={handleSwap}>
                    ⇄ Swap
                  </button>
                )}
                <button type="submit" className={styles.primaryBtn} disabled={!canCompare}>
                  Compare →
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      <section aria-label="Popular rivalries">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Popular Rivalries</h2>
          <span className={styles.sectionMeta}>Curated matchups</span>
        </div>

        {!state.loaded ? (
          <div className={styles.rivalryGrid} aria-hidden="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton" style={{ height: 108, borderRadius: 10 }} />
            ))}
          </div>
        ) : (
          <div className={styles.rivalryGrid}>
            {rivalries.map(r => (
              <Link
                key={r.slug}
                href={`/compare/${r.slug}`}
                className={styles.rivalryCard}
              >
                <div className={styles.rivalryHead}>
                  <span className={styles.rivalryLabel}>{r.label}</span>
                  <span className={styles.rivalryOdds}>
                    {r.winPctA}% · {r.winPctB}%
                  </span>
                </div>

                <div className={styles.rivalryMatchup}>
                  <div className={styles.rivalrySide}>
                    <Logo company={r.a} size={28} />
                    <div className={styles.rivalrySideInfo}>
                      <span className={styles.rivalryName}>{r.a.name}</span>
                      <span className={styles.rivalryRank}>
                        {isRanked(r.a) && r.a.rank != null ? `#${r.a.rank}` : '—'} · {Math.round(r.a.elo)}
                      </span>
                    </div>
                  </div>

                  <span className={styles.rivalryVs}>VS</span>

                  <div className={`${styles.rivalrySide} ${styles.rivalrySideRight}`}>
                    <Logo company={r.b} size={28} />
                    <div className={styles.rivalrySideInfo}>
                      <span className={styles.rivalryName}>{r.b.name}</span>
                      <span className={styles.rivalryRank}>
                        {isRanked(r.b) && r.b.rank != null ? `#${r.b.rank}` : '—'} · {Math.round(r.b.elo)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className={styles.rivalryMiniBar} aria-hidden="true">
                  <span
                    className={styles.rivalryMiniBarSeg}
                    style={{ width: `${r.winPctA}%`, background: lineColor(r.aId) }}
                  />
                  <span
                    className={styles.rivalryMiniBarSeg}
                    style={{ width: `${r.winPctB}%`, background: lineColor(r.bId) }}
                  />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
