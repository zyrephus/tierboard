'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  LEAGUE_PRESETS,
  type PresetKey,
  type SimMatch,
} from '@/lib/simulator';
import { BtLeagueLab } from './BtLeagueLab';
import { OrderProofPanel } from './OrderProofPanel';
import { RecencyCurve } from './RecencyCurve';
import { MatchupOddsCalc } from './MatchupOddsCalc';
import styles from './simulator.module.css';

function parsePreset(raw: string | null): PresetKey {
  if (raw && Object.hasOwn(LEAGUE_PRESETS, raw)) return raw as PresetKey;
  return 'balanced';
}

export function SimulatorScreen() {
  const searchParams = useSearchParams();

  const initialPreset = parsePreset(searchParams.get('preset'));
  const [presetKey, setPresetKey] = useState<PresetKey>(initialPreset);
  const [matches, setMatches] = useState<SimMatch[]>(() => [
    ...LEAGUE_PRESETS[initialPreset].matches,
  ]);
  const [companyAId, setCompanyAId] = useState<string | null>(() =>
    searchParams.get('a'),
  );
  const [companyBId, setCompanyBId] = useState<string | null>(() =>
    searchParams.get('b'),
  );

  // Sync URL query params quietly without triggering scroll resets
  const syncUrl = useCallback(
    (nextPreset: PresetKey, nextA: string | null, nextB: string | null) => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      params.set('preset', nextPreset);
      if (nextA) params.set('a', nextA);
      if (nextB) params.set('b', nextB);
      const qs = params.toString();
      const target = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
      window.history.replaceState(null, '', target);
    },
    [],
  );

  useEffect(() => {
    const urlPreset = parsePreset(searchParams.get('preset'));
    const urlA = searchParams.get('a');
    const urlB = searchParams.get('b');
    if (urlPreset !== presetKey && searchParams.has('preset')) {
      setPresetKey(urlPreset);
      setMatches([...LEAGUE_PRESETS[urlPreset].matches]);
    }
    if (urlA && urlA !== companyAId) setCompanyAId(urlA);
    if (urlB && urlB !== companyBId) setCompanyBId(urlB);
    // Only respond to external URL parameter navigation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleSelectPreset = useCallback(
    (key: PresetKey) => {
      setPresetKey(key);
      setMatches([...LEAGUE_PRESETS[key].matches]);
      syncUrl(key, companyAId, companyBId);
    },
    [companyAId, companyBId, syncUrl],
  );

  const handleReset = useCallback(() => {
    setMatches([...LEAGUE_PRESETS[presetKey].matches]);
  }, [presetKey]);

  const handleSelectPair = useCallback(
    (aId: string, bId: string) => {
      setCompanyAId(aId);
      setCompanyBId(bId);
      syncUrl(presetKey, aId, bId);
    },
    [presetKey, syncUrl],
  );

  return (
    <div className={styles.page}>
      <div className={styles.backRow}>
        <Link href="/methodology" className={styles.backLink}>
          ← How rankings work
        </Link>
        <span className={styles.backSep} aria-hidden="true">
          /
        </span>
        <Link href="/board" className={styles.backLink}>
          ← Board
        </Link>
      </div>

      <header className={styles.masthead}>
        <p className={styles.eyebrow}>TierBoard Model Lab · Bradley-Terry &amp; Recency</p>
        <h1 className={styles.headline}>Interactive Ranking Simulator</h1>
        <p className={styles.lede}>
          Verify every mathematical property behind TierBoard Aura directly in the browser:
          global MM convergence, order-independence vs sequential Elo, 30-day recency decay,
          and live head-to-head matchup probabilities.
        </p>

        <nav className={styles.toc} aria-label="Simulator sections">
          <a href="#mm-solver" className={styles.tocLink}>
            <span className={styles.tocNum}>01</span>
            <span>MM Solver</span>
          </a>
          <a href="#order-proof" className={styles.tocLink}>
            <span className={styles.tocNum}>02</span>
            <span>Order Proof</span>
          </a>
          <a href="#recency-decay" className={styles.tocLink}>
            <span className={styles.tocNum}>03</span>
            <span>Recency Decay</span>
          </a>
          <a href="#matchup-odds" className={styles.tocLink}>
            <span className={styles.tocNum}>04</span>
            <span>Live Odds</span>
          </a>
        </nav>
      </header>

      <BtLeagueLab
        presetKey={presetKey}
        matches={matches}
        onSelectPreset={handleSelectPreset}
        onChangeMatches={setMatches}
        onReset={handleReset}
      />

      <OrderProofPanel matches={matches} />

      <RecencyCurve />

      <MatchupOddsCalc
        companyAId={companyAId}
        companyBId={companyBId}
        onSelectPair={handleSelectPair}
      />
    </div>
  );
}
