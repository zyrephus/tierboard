import { CollectibleCompanyCard } from '@/components/CollectibleCompanyCard';
import type { CompanyState, CohortId } from '@/lib/types';

interface CompanyCardProps {
  company: CompanyState;
  cohort: CohortId;
  side: 'left' | 'right';
  onClick: () => void;
  picked: boolean;
  dimmed: boolean;
  isChampion?: boolean;
  disabled?: boolean;
}

export function CompanyCard({
  company,
  onClick,
  picked,
  dimmed,
  side,
  isChampion,
  disabled,
}: CompanyCardProps) {
  return (
    <CollectibleCompanyCard
      company={company}
      showTier={false}
      onSelect={onClick}
      disabled={disabled}
      isChampion={isChampion}
      picked={picked}
      dimmed={dimmed}
      showFooterCta
      hotkeyLabel={side === 'left' ? '←' : '→'}
      side={side}
      variant="vote"
      className="company-card"
    />
  );
}
