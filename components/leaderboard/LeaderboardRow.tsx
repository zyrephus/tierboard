import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { SectorPills } from '@/components/SectorPills';
import { TrendArrow } from './TrendArrow';
import type { RowData } from './types';
import { TierEmblem } from '@/components/TierEmblem';
import { tierFor } from '@/lib/tier';

export function LeaderboardRow({ c, showTrend, gridCols, locked = false }: { c: RowData; showTrend: boolean; gridCols: string; locked?: boolean }) {
  const trend = c.delta24h || 0;
  const tierBadge = tierFor(c.rank ?? c.displayRank);
  const stageSlug = c.stage ? c.stage.toLowerCase() : null;
  const cells = (
    <>
      <div className="cell cell-rank">
        <span className="rank-num">{c.displayRank}</span>
        <TierEmblem tier={tierBadge} size={22} />
      </div>
      <div className="cell cell-company">
        <Logo company={c} size={28} />
        <div className="row-info">
          <span className="row-name">
            {c.name}
          </span>
          <span className="row-tag">{c.tagline}</span>
        </div>
      </div>
      <div className="cell cell-sector">
        <SectorPills sectorIds={c.sectors} />
      </div>
      <div className="cell cell-stage" aria-label="Stage">
        {c.stage ? (
          <span className={`stage-tag stage-tag--${stageSlug}`}>{c.stage}</span>
        ) : (
          <span className="cell-empty">—</span>
        )}
      </div>
      <div className="cell cell-hq" aria-label="HQ">
        {c.hqCity ? (
          <span className="hq-text" title={c.hqCity}>{c.hqCity}</span>
        ) : (
          <span className="cell-empty">—</span>
        )}
      </div>
      <div className="cell cell-elo" aria-label="Aura">
        <span className="elo-num">{Math.round(c.effElo)}</span>
      </div>
      {showTrend && (
        <div className="cell cell-trend">
          <TrendArrow value={trend} />
        </div>
      )}
    </>
  );

  if (locked) {
    return (
      <div className="lb-row lb-row--locked" style={{ gridTemplateColumns: gridCols }} aria-hidden="true">
        {cells}
      </div>
    );
  }

  return (
    <Link href={`/company/${c.id}`} className="lb-row" style={{ gridTemplateColumns: gridCols }}>
      {cells}
    </Link>
  );
}
