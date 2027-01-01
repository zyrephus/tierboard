'use client';

import { useMemo } from 'react';
import { CHART_PRESETS, findActivePresetId } from '@/lib/chartPresets';
import type { CompanyState } from '@/lib/types';
import styles from './chart-extras.module.css';

interface ChartPresetsProps {
  companies: Record<string, CompanyState>;
  selectedIds: string[];
  loaded: boolean;
  onSelect: (ids: string[]) => void;
}

export function ChartPresets({ companies, selectedIds, loaded, onSelect }: ChartPresetsProps) {
  const activeId = useMemo(
    () => (loaded ? findActivePresetId(selectedIds, companies) : null),
    [loaded, selectedIds, companies],
  );

  const resolvedMap = useMemo(() => {
    const out: Record<string, string[]> = {};
    if (!loaded) return out;
    for (const preset of CHART_PRESETS) {
      out[preset.id] = preset.resolve(companies);
    }
    return out;
  }, [loaded, companies]);

  return (
    <section className={styles.presetsCard} aria-label="Chart presets">
      <div className={styles.presetsHead}>
        <h3 className={styles.presetsTitle}>Presets</h3>
      </div>
      <div className={styles.presetsBar} role="group" aria-label="Chart preset groups">
        {CHART_PRESETS.map(preset => {
          const ids = resolvedMap[preset.id] ?? [];
          const isActive = activeId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              className={`${styles.presetPill} ${isActive ? styles.presetPillActive : ''}`}
              aria-pressed={isActive}
              disabled={!loaded || ids.length === 0}
              onClick={() => onSelect(ids)}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
