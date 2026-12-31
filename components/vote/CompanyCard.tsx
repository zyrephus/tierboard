import { Logo } from '@/components/Logo';
import { SectorPills } from '@/components/SectorPills';
import { TierEmblem } from '@/components/TierEmblem';
import { tierFor } from '@/lib/tier';
import type { CompanyState, CohortId } from '@/lib/types';

interface CompanyCardProps {
  company: CompanyState;
  cohort: CohortId;
  side: 'left' | 'right';
  onClick: () => void;
  picked: boolean;
  dimmed: boolean;
  isChampion?: boolean;
}

export function CompanyCard({ company, onClick, picked, dimmed, side, isChampion }: CompanyCardProps) {
  const trend = company.delta24h || 0;
  return (
    <button
      className={`company-card ${picked ? 'picked' : ''} ${dimmed ? 'dimmed' : ''} side-${side}`}
      onClick={onClick}
      aria-label={`Vote for ${company.name}${isChampion ? ' (reigning champion)' : ''}`}
    >
      <div className="card-top">
        <Logo company={company} size={72} />
        <SectorPills sectorIds={company.sectors} max={3} size="md" />
      </div>
      <div className="card-mid">
        <div className="card-name-row">
          <h2 className="card-name">{company.name}</h2>
          {company.rank != null && <TierEmblem tier={tierFor(company.rank)} size={32} />}
        </div>
        <p className="card-tagline">{company.tagline}</p>
      </div>
      <div className="card-bottom">
        <div className="card-stat">
          <div className="stat-label">VOTES</div>
          <div className="stat-num">{company.votes.toLocaleString()}</div>
        </div>
        <div className="card-stat">
          <div className="stat-label">24H</div>
          <div className={`stat-num trend ${trend > 0 ? 'up' : trend < 0 ? 'down' : ''}`}>
            {trend > 0.5 ? '+' : ''}{Math.round(trend)}
          </div>
        </div>
      </div>
    </button>
  );
}
