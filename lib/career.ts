import type { Tier } from './tier';
import type { CompanyState } from './types';

// Exact rank -> tier mapping mirroring lib/tier.ts so lib/career.ts has zero
// runtime .ts-extension imports (passing both Next.js tsc and Node strip-types).
function tierForRank(rank: number): Tier {
  if (rank <= 20) return 'S';
  if (rank <= 50) return 'A';
  if (rank <= 100) return 'B';
  if (rank <= 200) return 'C';
  return 'D';
}

export type CareerStage = 'intern' | 'newgrad' | 'mid' | 'senior' | 'staff';

export interface CareerStageOption {
  id: CareerStage;
  label: string;
  shortLabel: string;
}

export const CAREER_STAGES: readonly CareerStageOption[] = [
  { id: 'intern', label: 'Intern', shortLabel: 'Intern' },
  { id: 'newgrad', label: 'New Grad', shortLabel: 'New Grad' },
  { id: 'mid', label: 'Mid', shortLabel: 'Mid' },
  { id: 'senior', label: 'Senior', shortLabel: 'Senior' },
  { id: 'staff', label: 'Staff+', shortLabel: 'Staff+' },
] as const;

const VALID_STAGES = new Set<CareerStage>(CAREER_STAGES.map(s => s.id));

export const MAX_CAREER_STOPS = 8;
export const MIN_STOP_YEARS = 0.25;
export const MAX_STOP_YEARS = 20;
export const DEFAULT_STOP_YEARS = 1;
export const TENURE_OPTIONS = [0.5, 1, 1.5, 2, 3, 4, 5, 6] as const;

export interface CareerStop {
  companyId: string;
  years: number;
  stage: CareerStage;
}

export interface CareerTrajectoryPoint {
  index: number;
  companyId: string;
  companyName: string;
  stage: CareerStage;
  years: number;
  elo: number;
  rank: number;
  tier: Tier;
  stepDelta: number | null;
}

export interface CareerScore {
  weightedAura: number;
  peakAura: number;
  peakStop: CareerTrajectoryPoint | null;
  tier: Tier;
  /** Standard percentile in [1..99] (higher is better, e.g. 95 => Top 5%), or 0 when empty. */
  percentile: number;
  netDelta: number;
  totalYears: number;
  rankedStopCount: number;
  sectorIds: string[];
  uniqueStages: CareerStage[];
  uniqueHqCities: string[];
  trajectoryPoints: CareerTrajectoryPoint[];
}

export interface NextOfferEvaluation {
  candidateId: string;
  candidateName: string;
  candidateAura: number;
  projectedAura: number;
  auraDelta: number;
  projectedPercentile: number;
  percentileDelta: number;
  currentTier: Tier;
  newTier: Tier;
  tierChanged: boolean;
}

export interface CareerPresetSlot {
  candidates: readonly string[];
  years: number;
  stage: CareerStage;
}

export interface CareerPreset {
  id: string;
  label: string;
  subtitle: string;
  slots: readonly CareerPresetSlot[];
}

export const CAREER_PRESETS: readonly CareerPreset[] = [
  {
    id: 'bigtech-ai',
    label: 'Big Tech → AI Lab',
    subtitle: 'Foundational scale to frontier research',
    slots: [
      { candidates: ['google', 'meta', 'amazon', 'microsoft'], years: 2, stage: 'newgrad' },
      { candidates: ['stripe', 'nvidia', 'deepmind', 'databricks'], years: 2, stage: 'mid' },
      { candidates: ['openai', 'anthropic', 'deepmind'], years: 1.5, stage: 'senior' },
    ],
  },
  {
    id: 'quant-track',
    label: 'Quant Track',
    subtitle: 'Low-latency trading & systematic research',
    slots: [
      { candidates: ['hudson-river', 'two-sigma', 'de-shaw', 'optiver'], years: 0.5, stage: 'intern' },
      { candidates: ['citadel', 'citadel-securities', 'jump-trading', 'hudson-river'], years: 2, stage: 'newgrad' },
      { candidates: ['jane-street', 'citadel', 'hudson-river'], years: 2, stage: 'senior' },
    ],
  },
  {
    id: 'startup-public',
    label: 'Startup → Public',
    subtitle: 'Early craft to public market giant',
    slots: [
      { candidates: ['linear', 'vercel', 'ramp', 'figma'], years: 1.5, stage: 'newgrad' },
      { candidates: ['figma', 'anduril', 'stripe', 'vercel'], years: 2, stage: 'mid' },
      { candidates: ['nvidia', 'meta', 'google', 'apple'], years: 2, stage: 'senior' },
    ],
  },
  {
    id: 'devtools-trail',
    label: 'DevTools Trail',
    subtitle: 'High-craft developer & design platforms',
    slots: [
      { candidates: ['linear', 'supabase', 'github', 'vercel'], years: 1.5, stage: 'newgrad' },
      { candidates: ['vercel', 'cloudflare', 'datadog', 'figma'], years: 2, stage: 'mid' },
      { candidates: ['figma', 'stripe', 'anthropic', 'openai'], years: 2, stage: 'staff' },
    ],
  },
];

export function stageLabel(stage: CareerStage): string {
  return CAREER_STAGES.find(s => s.id === stage)?.label ?? 'Mid';
}

export function clampYears(years: number): number {
  if (!Number.isFinite(years)) return DEFAULT_STOP_YEARS;
  const clamped = Math.min(MAX_STOP_YEARS, Math.max(MIN_STOP_YEARS, years));
  return Math.round(clamped * 100) / 100;
}

export function formatYears(years: number): string {
  const rounded = Math.round(years * 100) / 100;
  return `${rounded}y`;
}

export function topPercentFor(percentile: number): number {
  if (!Number.isFinite(percentile) || percentile <= 0) return 99;
  return Math.max(1, Math.min(99, Math.round(100 - percentile)));
}

function getRankedCompanies(companies: Record<string, CompanyState>): CompanyState[] {
  return Object.values(companies)
    .filter(c => c && c.games > 0 && Number.isFinite(c.elo))
    .sort((a, b) => b.elo - a.elo || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function rankAgainstBoard(aura: number, ranked: CompanyState[]): number {
  let above = 0;
  for (const company of ranked) {
    if (company.elo > aura) above++;
    else break;
  }
  return above + 1;
}

function percentileAgainstBoard(aura: number, ranked: CompanyState[]): number {
  if (ranked.length === 0) return 0;
  let above = 0;
  for (const company of ranked) {
    if (company.elo > aura) above++;
    else break;
  }
  const raw = Math.round(((ranked.length - above) / ranked.length) * 100);
  return Math.max(1, Math.min(99, raw));
}

export function computeCareerScore(
  stops: readonly CareerStop[],
  companies: Record<string, CompanyState>,
): CareerScore {
  const ranked = getRankedCompanies(companies);
  const rankMap = new Map<string, number>();
  ranked.forEach((c, idx) => rankMap.set(c.id, idx + 1));

  const trajectoryPoints: CareerTrajectoryPoint[] = [];
  const sectorCounts = new Map<string, number>();
  const sectorOrder: string[] = [];
  const uniqueStages: CareerStage[] = [];
  const seenStages = new Set<CareerStage>();
  const uniqueHqCities: string[] = [];
  const seenCities = new Set<string>();

  let weightedSum = 0;
  let totalYears = 0;

  for (const stop of stops) {
    const company = companies[stop.companyId];
    if (!company || company.games <= 0 || !Number.isFinite(company.elo)) continue;

    const years = clampYears(stop.years);
    const stage: CareerStage = VALID_STAGES.has(stop.stage) ? stop.stage : 'mid';
    const companyRank = rankMap.get(company.id) ?? rankAgainstBoard(company.elo, ranked);
    const prev = trajectoryPoints.length > 0 ? trajectoryPoints[trajectoryPoints.length - 1] : null;
    const stepDelta = prev ? Math.round(company.elo - prev.elo) : null;

    trajectoryPoints.push({
      index: trajectoryPoints.length,
      companyId: company.id,
      companyName: company.name,
      stage,
      years,
      elo: Math.round(company.elo),
      rank: companyRank,
      tier: tierForRank(companyRank),
      stepDelta,
    });

    weightedSum += company.elo * years;
    totalYears += years;

    for (const sectorId of company.sectors ?? []) {
      if (!sectorCounts.has(sectorId)) sectorOrder.push(sectorId);
      sectorCounts.set(sectorId, (sectorCounts.get(sectorId) ?? 0) + 1);
    }

    if (!seenStages.has(stage)) {
      seenStages.add(stage);
      uniqueStages.push(stage);
    }

    const city = company.hqCity?.trim();
    if (city) {
      const normalized = city.toLowerCase();
      if (!seenCities.has(normalized)) {
        seenCities.add(normalized);
        uniqueHqCities.push(city);
      }
    }
  }

  if (trajectoryPoints.length === 0 || totalYears <= 0) {
    return {
      weightedAura: 0,
      peakAura: 0,
      peakStop: null,
      tier: 'D',
      percentile: 0,
      netDelta: 0,
      totalYears: 0,
      rankedStopCount: 0,
      sectorIds: [],
      uniqueStages: [],
      uniqueHqCities: [],
      trajectoryPoints: [],
    };
  }

  const rawWeightedAura = weightedSum / totalYears;
  const weightedAura = Math.round(rawWeightedAura);

  let peakStop = trajectoryPoints[0];
  for (const pt of trajectoryPoints) {
    if (pt.elo > peakStop.elo) peakStop = pt;
  }

  const syntheticRank = rankAgainstBoard(rawWeightedAura, ranked);
  const tier = tierForRank(syntheticRank);
  const percentile = percentileAgainstBoard(rawWeightedAura, ranked);
  const netDelta =
    trajectoryPoints.length >= 2
      ? trajectoryPoints[trajectoryPoints.length - 1].elo - trajectoryPoints[0].elo
      : 0;

  const sectorIds = [...sectorOrder].sort((a, b) => {
    const diff = (sectorCounts.get(b) ?? 0) - (sectorCounts.get(a) ?? 0);
    return diff !== 0 ? diff : sectorOrder.indexOf(a) - sectorOrder.indexOf(b);
  });

  return {
    weightedAura,
    peakAura: peakStop.elo,
    peakStop,
    tier,
    percentile,
    netDelta,
    totalYears: Math.round(totalYears * 100) / 100,
    rankedStopCount: trajectoryPoints.length,
    sectorIds,
    uniqueStages,
    uniqueHqCities,
    trajectoryPoints,
  };
}

function inferNextStage(stops: readonly CareerStop[]): CareerStage {
  if (stops.length === 0) return 'newgrad';
  const last = stops[stops.length - 1].stage;
  const order: CareerStage[] = ['intern', 'newgrad', 'mid', 'senior', 'staff'];
  const idx = order.indexOf(last);
  if (idx === -1) return 'mid';
  return order[Math.min(order.length - 1, idx + 1)];
}

export function evaluateNextOffer(
  stops: readonly CareerStop[],
  candidateId: string,
  companies: Record<string, CompanyState>,
  nextYears = 2,
): NextOfferEvaluation | null {
  const candidate = companies[candidateId];
  if (!candidate || candidate.games <= 0 || !Number.isFinite(candidate.elo)) {
    return null;
  }

  const current = computeCareerScore(stops, companies);
  const nextStop: CareerStop = {
    companyId: candidate.id,
    years: clampYears(nextYears),
    stage: inferNextStage(stops),
  };
  const projected = computeCareerScore([...stops, nextStop], companies);

  return {
    candidateId: candidate.id,
    candidateName: candidate.name,
    candidateAura: Math.round(candidate.elo),
    projectedAura: projected.weightedAura,
    auraDelta: projected.weightedAura - current.weightedAura,
    projectedPercentile: projected.percentile,
    percentileDelta: projected.percentile - current.percentile,
    currentTier: current.tier,
    newTier: projected.tier,
    tierChanged: current.rankedStopCount > 0 && projected.tier !== current.tier,
  };
}

const VALID_COMPANY_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

export function encodeCareerPath(stops: readonly CareerStop[]): string {
  const parts: string[] = [];
  for (const stop of stops) {
    if (parts.length >= MAX_CAREER_STOPS) break;
    const id = stop.companyId.trim().toLowerCase();
    if (!VALID_COMPANY_ID_RE.test(id)) continue;
    const years = clampYears(stop.years);
    const stage: CareerStage = VALID_STAGES.has(stop.stage) ? stop.stage : 'mid';
    parts.push(`${id}:${years}:${stage}`);
  }
  return parts.join(',');
}

export function decodeCareerPath(param: string | null | undefined): CareerStop[] {
  if (!param || typeof param !== 'string') return [];
  const stops: CareerStop[] = [];
  const segments = param.split(',');

  for (const rawSegment of segments) {
    if (stops.length >= MAX_CAREER_STOPS) break;
    const segment = rawSegment.trim();
    if (!segment) continue;

    const pieces = segment.split(':');
    if (pieces.length !== 3) continue;

    const [rawId, rawYears, rawStage] = pieces;
    const companyId = rawId.trim().toLowerCase();
    if (!VALID_COMPANY_ID_RE.test(companyId)) continue;

    if (!rawYears.trim()) continue;
    const parsedYears = Number(rawYears);
    if (!Number.isFinite(parsedYears) || parsedYears <= 0) continue;

    const stage = rawStage.trim().toLowerCase() as CareerStage;
    if (!VALID_STAGES.has(stage)) continue;

    stops.push({
      companyId,
      years: clampYears(parsedYears),
      stage,
    });
  }

  return stops;
}

export function resolveCareerPreset(
  preset: CareerPreset,
  companies: Record<string, CompanyState>,
): CareerStop[] {
  const used = new Set<string>();
  const resolved: CareerStop[] = [];

  for (const slot of preset.slots) {
    const pick =
      slot.candidates.find(id => {
        const c = companies[id];
        return c && c.games > 0 && !used.has(id);
      }) ??
      slot.candidates.find(id => {
        const c = companies[id];
        return c && c.games > 0;
      });

    if (pick) {
      used.add(pick);
      resolved.push({
        companyId: pick,
        years: clampYears(slot.years),
        stage: slot.stage,
      });
    }
  }

  return resolved;
}

export function formatCareerSummary(
  score: CareerScore,
  sectorNames: Record<string, string> = {},
): string {
  if (score.rankedStopCount === 0) {
    return 'TierBoard Career Passport — Add ranked companies at tierboard.xyz/career';
  }

  const topPct = topPercentFor(score.percentile);
  const pathLine = score.trajectoryPoints
    .map(pt => `${pt.companyName} (${formatYears(pt.years)}, ${stageLabel(pt.stage)})`)
    .join(' → ');
  const climbStr =
    score.trajectoryPoints.length >= 2
      ? ` · Net Climb ${score.netDelta >= 0 ? `+${score.netDelta}` : `−${Math.abs(score.netDelta)}`}`
      : '';
  const sectors = score.sectorIds
    .slice(0, 4)
    .map(id => sectorNames[id] ?? id)
    .join(', ');

  const lines = [
    `TierBoard Career Passport — Tier ${score.tier} · Aura ${score.weightedAura} (Top ${topPct}%)`,
    `Path: ${pathLine}`,
    `Peak: ${score.peakStop?.companyName ?? '—'} (${score.peakAura})${climbStr} · ${formatYears(score.totalYears)} total`,
  ];
  if (sectors) lines.push(`Sectors: ${sectors}`);
  lines.push('Grade yours: https://tierboard.xyz/career');
  return lines.join('\n');
}
