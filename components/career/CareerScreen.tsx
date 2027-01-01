'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useShell } from '@/components/Shell';
import { Logo } from '@/components/Logo';
import { TierEmblem } from '@/components/TierEmblem';
import { SectorPill } from '@/components/SectorPill';
import { useSectors } from '@/lib/sectors-context';
import { tierFor } from '@/lib/tier';
import {
  CAREER_PRESETS,
  CAREER_STAGES,
  DEFAULT_STOP_YEARS,
  MAX_CAREER_STOPS,
  TENURE_OPTIONS,
  computeCareerScore,
  decodeCareerPath,
  encodeCareerPath,
  evaluateNextOffer,
  formatYears,
  resolveCareerPreset,
  stageLabel,
  topPercentFor,
} from '@/lib/career';
import type { CareerStage, CareerStop, CareerTrajectoryPoint } from '@/lib/career';
import type { CompanyState } from '@/lib/types';
import { CareerPassportCard } from './CareerPassportCard';
import styles from './career.module.css';

interface CompanyComboboxProps {
  companies: CompanyState[];
  placeholder: string;
  ariaLabel: string;
  disabled?: boolean;
  onSelect: (company: CompanyState) => void;
}

function CompanyCombobox({
  companies,
  placeholder,
  ariaLabel,
  disabled = false,
  onSelect,
}: CompanyComboboxProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return companies.slice(0, 12);
    const starts: CompanyState[] = [];
    const contains: CompanyState[] = [];
    for (const c of companies) {
      const name = c.name.toLowerCase();
      const id = c.id.toLowerCase();
      if (name.startsWith(q) || id.startsWith(q)) {
        starts.push(c);
      } else if (name.includes(q) || id.includes(q) || c.tagline.toLowerCase().includes(q)) {
        contains.push(c);
      }
    }
    return [...starts, ...contains].slice(0, 12);
  }, [companies, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  useEffect(() => {
    const onDocPointer = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocPointer);
    return () => document.removeEventListener('mousedown', onDocPointer);
  }, []);

  const pick = (company: CompanyState) => {
    onSelect(company);
    setQuery('');
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActiveIdx(prev => (matches.length ? (prev + 1) % matches.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActiveIdx(prev => (matches.length ? (prev - 1 + matches.length) % matches.length : 0));
    } else if (e.key === 'Enter') {
      if (open && matches[activeIdx]) {
        e.preventDefault();
        pick(matches[activeIdx]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className={styles.comboWrap} ref={wrapRef}>
      <div className={`${styles.comboInputRow} ${disabled ? styles.comboInputRowDisabled : ''}`}>
        <span className={styles.comboIcon} aria-hidden="true">+</span>
        <input
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[activeIdx] ? `${listId}-opt-${activeIdx}` : undefined}
          className={styles.comboInput}
          placeholder={placeholder}
          value={query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={e => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        {query && !disabled && (
          <button
            type="button"
            className={styles.comboClear}
            aria-label="Clear search"
            onClick={() => setQuery('')}
          >
            ×
          </button>
        )}
      </div>

      {open && !disabled && (
        <ul id={listId} role="listbox" className={styles.comboList}>
          {matches.length === 0 ? (
            <li className={styles.comboEmpty}>No ranked companies match &ldquo;{query}&rdquo;</li>
          ) : (
            matches.map((company, idx) => {
              const rank = company.rank ?? idx + 1;
              return (
                <li
                  key={company.id}
                  id={`${listId}-opt-${idx}`}
                  role="option"
                  aria-selected={idx === activeIdx}
                >
                  <button
                    type="button"
                    className={`${styles.comboOption} ${idx === activeIdx ? styles.comboOptionActive : ''}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => pick(company)}
                  >
                    <Logo company={company} size={22} />
                    <span className={styles.comboOptionName}>{company.name}</span>
                    <span className={styles.comboOptionMeta}>
                      <span>{Math.round(company.elo)}</span>
                      <TierEmblem tier={tierFor(rank)} size={18} />
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

function TrajectorySparkline({
  points,
  weightedAura,
}: {
  points: CareerTrajectoryPoint[];
  weightedAura: number;
}) {
  const width = 640;
  const height = 172;
  const padLeft = 52;
  const padRight = 42;
  const padTop = 34;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const elos = points.map(p => p.elo);
  const minRaw = elos.length ? Math.min(...elos) : 1500;
  const maxRaw = elos.length ? Math.max(...elos) : 1900;
  const spread = Math.max(80, maxRaw - minRaw);
  const yMin = Math.floor((minRaw - spread * 0.22) / 10) * 10;
  const yMax = Math.ceil((maxRaw + spread * 0.22) / 10) * 10;
  const ySpan = Math.max(40, yMax - yMin);

  const coords = points.map((pt, i) => ({
    x:
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (i / (points.length - 1)) * plotW,
    y: padTop + ((yMax - pt.elo) / ySpan) * plotH,
    pt,
  }));

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length >= 2
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
      : '';
  const avgY = padTop + ((yMax - weightedAura) / ySpan) * plotH;

  const yTicks = [yMax, Math.round((yMax + yMin) / 2), yMin];

  const ariaSummary = points
    .map(p => `${p.companyName} ${p.elo}`)
    .join(' to ');

  return (
    <div className={styles.sparkWrap}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={styles.sparkSvg}
        role="img"
        aria-label={`Career trajectory sparkline: ${ariaSummary}`}
      >
        <defs>
          <linearGradient id="career-spark-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((val, idx) => {
          const y = padTop + (idx / (yTicks.length - 1)) * plotH;
          return (
            <g key={val}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3}
                textAnchor="end"
                fontFamily="var(--font-mono)"
                fontSize="10"
                fill="var(--text-dim)"
              >
                {val}
              </text>
            </g>
          );
        })}

        {weightedAura > 0 && (
          <line
            x1={padLeft}
            y1={avgY}
            x2={width - padRight}
            y2={avgY}
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {areaPath && <path d={areaPath} fill="url(#career-spark-fill)" />}

        {coords.length >= 2 && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {/* Step delta pills on each segment */}
        {coords.slice(1).map((c, idx) => {
          const prev = coords[idx];
          const delta = c.pt.stepDelta;
          if (delta === null) return null;
          const midX = (prev.x + c.x) / 2;
          const midY = (prev.y + c.y) / 2;
          const label = delta > 0 ? `+${delta}` : delta < 0 ? `−${Math.abs(delta)}` : '0';
          const pillW = Math.max(32, label.length * 7 + 10);
          const pillY = midY < padTop + 26 ? midY + 14 : midY - 16;
          const fillBg =
            delta > 0 ? 'var(--green-bg)' : delta < 0 ? 'var(--red-bg)' : 'var(--bg-elev)';
          const fillText =
            delta > 0 ? 'var(--green)' : delta < 0 ? 'var(--red)' : 'var(--text-dim)';
          return (
            <g key={`delta-${c.pt.index}`}>
              <rect
                x={midX - pillW / 2}
                y={pillY - 9}
                width={pillW}
                height={18}
                rx={4}
                fill={fillBg}
                stroke="var(--border)"
                strokeWidth="0.75"
              />
              <text
                x={midX}
                y={pillY + 3.5}
                textAnchor="middle"
                fontFamily="var(--font-mono)"
                fontSize="10"
                fontWeight="600"
                fill={fillText}
              >
                {label}
              </text>
            </g>
          );
        })}

        {/* Stop nodes & labels */}
        {coords.map(c => {
          const shortName =
            c.pt.companyName.length > 12 ? `${c.pt.companyName.slice(0, 11)}…` : c.pt.companyName;
          return (
            <g key={`node-${c.pt.index}`}>
              <circle
                cx={c.x}
                cy={c.y}
                r={5}
                fill="var(--bg-elev)"
                stroke="var(--accent)"
                strokeWidth="2.2"
              />
              <text
                x={c.x}
                y={c.y > padTop + 18 ? c.y - 11 : c.y + 18}
                textAnchor="middle"
                fontFamily="var(--font-mono)"
                fontSize="10.5"
                fontWeight="600"
                fill="var(--text)"
              >
                {c.pt.elo}
              </text>
              <text
                x={c.x}
                y={height - 10}
                textAnchor="middle"
                fontFamily="var(--font-mono)"
                fontSize="10"
                fill="var(--text-muted)"
              >
                {shortName}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function CareerSkeleton() {
  return (
    <div className={styles.page} aria-hidden="true">
      <div className={styles.header}>
        <div className={styles.headerCopy}>
          <div className="skeleton" style={{ width: 140, height: 12 }} />
          <div className="skeleton" style={{ width: 290, height: 26 }} />
          <div className="skeleton" style={{ width: 420, maxWidth: '100%', height: 14 }} />
        </div>
      </div>
      <div className={styles.skeletonGrid}>
        <div className={styles.panel}>
          <div className="skeleton" style={{ width: '100%', height: 38, marginBottom: 14 }} />
          <div className="skeleton" style={{ width: '100%', height: 68, marginBottom: 10 }} />
          <div className="skeleton" style={{ width: '100%', height: 68, marginBottom: 10 }} />
          <div className="skeleton" style={{ width: '100%', height: 68 }} />
        </div>
        <div className={styles.rightCol}>
          <div className={styles.panel}>
            <div className="skeleton" style={{ width: '100%', height: 84, marginBottom: 16 }} />
            <div className="skeleton" style={{ width: '100%', height: 168 }} />
          </div>
          <div className={styles.panel}>
            <div className="skeleton" style={{ width: '100%', height: 210 }} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function CareerScreen() {
  const { state } = useShell();
  const sectors = useSectors();
  const searchParams = useSearchParams();
  const pathParam = searchParams.get('path');

  const [stops, setStops] = useState<CareerStop[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [whatIfId, setWhatIfId] = useState<string | null>(null);
  const [whatIfYears, setWhatIfYears] = useState<number>(2);

  const rankedCompanies = useMemo(() => {
    return Object.values(state.companies)
      .filter(c => c.games > 0)
      .sort((a, b) => b.elo - a.elo || a.name.localeCompare(b.name));
  }, [state.companies]);

  // Initialize from ?path=... once companies load (keeping empty if no ?path or invalid)
  useEffect(() => {
    if (!state.loaded || initialized) return;
    if (pathParam) {
      const decoded = decodeCareerPath(pathParam).filter(
        s => state.companies[s.companyId] && state.companies[s.companyId].games > 0,
      );
      setStops(decoded);
    }
    setInitialized(true);
  }, [state.loaded, initialized, pathParam, state.companies]);

  // Keep browser URL synced with ?path=... without triggering full Next navigation reloads
  const encodedPath = useMemo(() => encodeCareerPath(stops), [stops]);
  useEffect(() => {
    if (!initialized || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const current = url.searchParams.get('path') ?? '';
    if (current === encodedPath) return;
    if (encodedPath) url.searchParams.set('path', encodedPath);
    else url.searchParams.delete('path');
    window.history.replaceState(null, '', url.pathname + url.search);
  }, [encodedPath, initialized]);

  const score = useMemo(
    () => computeCareerScore(stops, state.companies),
    [stops, state.companies],
  );

  const whatIfEval = useMemo(() => {
    if (!whatIfId) return null;
    return evaluateNextOffer(stops, whatIfId, state.companies, whatIfYears);
  }, [stops, whatIfId, state.companies, whatIfYears]);

  const whatIfCompany = whatIfId ? state.companies[whatIfId] : null;

  const quickOfferSuggestions = useMemo(() => {
    const lastId = stops.length > 0 ? stops[stops.length - 1].companyId : null;
    const preferred = ['openai', 'anthropic', 'jane-street', 'stripe', 'nvidia', 'google'];
    const picks: CompanyState[] = [];
    for (const id of preferred) {
      const c = state.companies[id];
      if (c && c.games > 0 && c.id !== lastId && !picks.some(p => p.id === c.id)) {
        picks.push(c);
      }
      if (picks.length >= 4) break;
    }
    if (picks.length < 4) {
      for (const c of rankedCompanies) {
        if (c.id !== lastId && !picks.some(p => p.id === c.id)) {
          picks.push(c);
        }
        if (picks.length >= 4) break;
      }
    }
    return picks;
  }, [stops, state.companies, rankedCompanies]);

  const inferNextStage = useCallback((current: CareerStop[]): CareerStage => {
    if (current.length === 0) return 'newgrad';
    const order: CareerStage[] = ['intern', 'newgrad', 'mid', 'senior', 'staff'];
    const idx = order.indexOf(current[current.length - 1].stage);
    return order[Math.min(order.length - 1, Math.max(0, idx) + 1)];
  }, []);

  const handleAddStop = useCallback(
    (company: CompanyState, years = DEFAULT_STOP_YEARS) => {
      setStops(prev => {
        if (prev.length >= MAX_CAREER_STOPS) return prev;
        return [
          ...prev,
          { companyId: company.id, years, stage: inferNextStage(prev) },
        ];
      });
      setActivePresetId(null);
    },
    [inferNextStage],
  );

  const handleApplyPreset = useCallback(
    (presetId: string) => {
      const preset = CAREER_PRESETS.find(p => p.id === presetId);
      if (!preset) return;
      const resolved = resolveCareerPreset(preset, state.companies);
      setStops(resolved);
      setActivePresetId(presetId);
    },
    [state.companies],
  );

  const handleUpdateStop = useCallback((index: number, patch: Partial<CareerStop>) => {
    setStops(prev =>
      prev.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    );
    setActivePresetId(null);
  }, []);

  const handleMoveStop = useCallback((index: number, direction: -1 | 1) => {
    setStops(prev => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setActivePresetId(null);
  }, []);

  const handleRemoveStop = useCallback((index: number) => {
    setStops(prev => prev.filter((_, i) => i !== index));
    setActivePresetId(null);
  }, []);

  const handleReset = useCallback(() => {
    setStops([]);
    setActivePresetId(null);
    setWhatIfId(null);
  }, []);

  if (!state.loaded) return <CareerSkeleton />;

  const hasScore = score.rankedStopCount > 0;
  const topPct = hasScore ? topPercentFor(score.percentile) : null;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <span className={styles.eyebrow}>TierBoard Index · Career Grader</span>
          <h1 className={styles.title}>Career Path &amp; Resume Aura</h1>
          <p className={styles.subtitle}>
            Score your chronological company trajectory against TierBoard&apos;s live community rankings, preview your next offer, and export a 1200×630 passport.
          </p>
        </div>
        <div className={styles.headerMeta}>
          <span className={styles.headerMetaDot} aria-hidden="true" />
          <span>{rankedCompanies.length} ranked companies</span>
        </div>
      </header>

      {/* Quick Presets Strip */}
      <section className={styles.presetsBar} aria-label="Quick career presets">
        <span className={styles.presetsLabel}>Presets</span>
        {CAREER_PRESETS.map(preset => (
          <button
            key={preset.id}
            type="button"
            className={`${styles.presetBtn} ${activePresetId === preset.id ? styles.presetBtnActive : ''}`}
            onClick={() => handleApplyPreset(preset.id)}
            title={preset.subtitle}
          >
            {preset.label}
          </button>
        ))}
      </section>

      <div className={styles.workspace}>
        {/* Left Column: Chronological Path Builder */}
        <div className={styles.leftCol}>
          <section className={styles.panel} aria-label="Chronological career path builder">
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>Path Builder</h2>
              <span className={styles.panelMeta}>
                {stops.length} / {MAX_CAREER_STOPS} stops
                {score.totalYears > 0 ? ` · ${formatYears(score.totalYears)}` : ''}
              </span>
            </div>

            <CompanyCombobox
              companies={rankedCompanies}
              placeholder={
                stops.length >= MAX_CAREER_STOPS
                  ? 'Maximum 8 stops reached'
                  : 'Add a company (e.g. Stripe, OpenAI, Google)...'
              }
              ariaLabel="Add a company to your career path"
              disabled={stops.length >= MAX_CAREER_STOPS}
              onSelect={company => handleAddStop(company, DEFAULT_STOP_YEARS)}
            />

            {stops.length >= MAX_CAREER_STOPS && (
              <p className={styles.limitNote}>
                Paths are capped at {MAX_CAREER_STOPS} stops for clean passport legibility.
              </p>
            )}

            {stops.length === 0 ? (
              <div className={styles.emptyPath}>
                <p className={styles.emptyPathTitle}>Build your chronological timeline</p>
                <p className={styles.emptyPathBody}>
                  Search above to add companies from earliest to current, or tap a preset above for an instant example.
                </p>
              </div>
            ) : (
              <ol className={styles.stopList}>
                {stops.map((stop, idx) => {
                  const company = state.companies[stop.companyId];
                  if (!company) return null;
                  const pt = score.trajectoryPoints[idx];
                  const tenureValues = TENURE_OPTIONS.includes(stop.years as (typeof TENURE_OPTIONS)[number])
                    ? [...TENURE_OPTIONS]
                    : [...TENURE_OPTIONS, stop.years].sort((a, b) => a - b);

                  return (
                    <li key={`${stop.companyId}-${idx}`} className={styles.stopItem}>
                      <div className={styles.stopTop}>
                        <span className={styles.stopNum}>{String(idx + 1).padStart(2, '0')}</span>
                        <Logo company={company} size={28} />
                        <div className={styles.stopIdentity}>
                          <Link href={`/company/${company.id}`} className={styles.stopNameLink}>
                            {company.name}
                          </Link>
                          <span className={styles.stopSub}>
                            <span>Aura {Math.round(company.elo)}</span>
                            {pt && <span>· #{pt.rank}</span>}
                            {pt && pt.stepDelta !== null && (
                              <span
                                className={
                                  pt.stepDelta > 0
                                    ? styles.stopDeltaUp
                                    : pt.stepDelta < 0
                                      ? styles.stopDeltaDown
                                      : ''
                                }
                              >
                                {pt.stepDelta > 0
                                  ? `+${pt.stepDelta}`
                                  : pt.stepDelta < 0
                                    ? `−${Math.abs(pt.stepDelta)}`
                                    : '0'}
                              </span>
                            )}
                          </span>
                        </div>
                        {pt && <TierEmblem tier={pt.tier} size={22} />}
                      </div>

                      <div className={styles.stopControls}>
                        <select
                          aria-label={`Tenure at ${company.name}`}
                          className={styles.selectControl}
                          value={stop.years}
                          onChange={e =>
                            handleUpdateStop(idx, { years: Number(e.target.value) })
                          }
                        >
                          {tenureValues.map(y => (
                            <option key={y} value={y}>
                              {formatYears(y)}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label={`Career stage at ${company.name}`}
                          className={styles.selectControl}
                          value={stop.stage}
                          onChange={e =>
                            handleUpdateStop(idx, { stage: e.target.value as CareerStage })
                          }
                        >
                          {CAREER_STAGES.map(st => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>

                        <div className={styles.stopActions}>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={`Move ${company.name} up`}
                            disabled={idx === 0}
                            onClick={() => handleMoveStop(idx, -1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={`Move ${company.name} down`}
                            disabled={idx === stops.length - 1}
                            onClick={() => handleMoveStop(idx, 1)}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                            aria-label={`Remove ${company.name}`}
                            onClick={() => handleRemoveStop(idx)}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        {/* Right Column: Live Grade Sheet + What-If + Passport */}
        <div className={styles.rightCol}>
          {/* Live Grade Sheet */}
          <section className={`${styles.panel} ${styles.panelAccent}`} aria-label="Live career grade sheet">
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>Live Grade Sheet</h2>
              <span className={styles.panelMeta}>Tenure-weighted Bradley–Terry Aura</span>
            </div>

            <div className={styles.kpiGrid}>
              <div className={styles.kpiCell}>
                <span className={styles.kpiLabel}>Career Aura</span>
                <div className={styles.kpiHeroRow}>
                  <span className={styles.kpiAuraVal} data-testid="career-aura-value">
                    {hasScore ? score.weightedAura : '—'}
                  </span>
                  {hasScore && <TierEmblem tier={score.tier} size={34} />}
                </div>
                <span className={styles.kpiSub}>
                  {hasScore ? `Tier ${score.tier} aggregate` : 'Add 1+ companies'}
                </span>
              </div>

              <div className={styles.kpiCell}>
                <span className={styles.kpiLabel}>Global Percentile</span>
                <span className={styles.kpiVal} data-testid="career-percentile-value">
                  {topPct != null ? `Top ${topPct}%` : '—'}
                </span>
                <span className={styles.kpiSub}>
                  {hasScore ? `${score.percentile}th percentile` : 'Across ranked index'}
                </span>
              </div>

              <div className={styles.kpiCell}>
                <span className={styles.kpiLabel}>Peak Stop</span>
                <span className={styles.kpiVal} data-testid="career-peak-value">
                  {score.peakStop ? score.peakAura : '—'}
                </span>
                <span className={styles.kpiSub}>
                  {score.peakStop ? score.peakStop.companyName : 'Highest stop ELO'}
                </span>
              </div>

              <div className={styles.kpiCell}>
                <span className={styles.kpiLabel}>Net Climb</span>
                <span
                  data-testid="career-climb-value"
                  className={`${styles.kpiVal} ${
                    score.trajectoryPoints.length >= 2
                      ? score.netDelta > 0
                        ? styles.valUp
                        : score.netDelta < 0
                          ? styles.valDown
                          : ''
                      : ''
                  }`}
                >
                  {score.trajectoryPoints.length >= 2
                    ? score.netDelta > 0
                      ? `+${score.netDelta}`
                      : score.netDelta < 0
                        ? `−${Math.abs(score.netDelta)}`
                        : '0'
                    : '—'}
                </span>
                <span className={styles.kpiSub}>
                  {score.trajectoryPoints.length >= 2
                    ? 'First stop → current'
                    : 'Needs 2+ stops'}
                </span>
              </div>
            </div>

            {score.trajectoryPoints.length > 0 && (
              <div className={styles.sparkSection}>
                <div className={styles.sparkHead}>
                  <span className={styles.sparkTitle}>Trajectory</span>
                  <span className={styles.sparkNote}>
                    Step deltas between consecutive stops
                  </span>
                </div>
                <TrajectorySparkline
                  points={score.trajectoryPoints}
                  weightedAura={score.weightedAura}
                />
              </div>
            )}

            <div className={styles.breadthSection}>
              <div className={styles.breadthBlock}>
                <span className={styles.breadthLabel}>
                  Sectors ({score.sectorIds.length})
                </span>
                <div className={styles.pillRow}>
                  {score.sectorIds.length > 0 ? (
                    score.sectorIds.map(id => <SectorPill key={id} sectorId={id} size="sm" />)
                  ) : (
                    <span className={styles.neutralPill}>—</span>
                  )}
                </div>
              </div>

              <div className={styles.breadthBlock}>
                <span className={styles.breadthLabel}>
                  Stage Mix ({score.uniqueStages.length})
                </span>
                <div className={styles.pillRow}>
                  {score.uniqueStages.length > 0 ? (
                    score.uniqueStages.map(st => (
                      <span key={st} className={styles.neutralPill}>
                        {stageLabel(st)}
                      </span>
                    ))
                  ) : (
                    <span className={styles.neutralPill}>—</span>
                  )}
                </div>
              </div>

              <div className={styles.breadthBlock}>
                <span className={styles.breadthLabel}>
                  HQ Hubs ({score.uniqueHqCities.length})
                </span>
                <div className={styles.pillRow}>
                  {score.uniqueHqCities.length > 0 ? (
                    score.uniqueHqCities.map(city => (
                      <span key={city} className={styles.neutralPill} title={city}>
                        {city}
                      </span>
                    ))
                  ) : (
                    <span className={styles.neutralPill}>—</span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* What-If Next Offer Strip */}
          <section className={styles.panel} aria-label="What-if next offer simulator">
            <div className={styles.whatIfHeaderRow}>
              <h2 className={styles.panelTitle}>What-If Next Offer</h2>
              <div className={styles.tenureToggle} role="group" aria-label="Projected next offer tenure">
                {[1, 2, 3].map(yr => (
                  <button
                    key={yr}
                    type="button"
                    className={`${styles.tenureBtn} ${whatIfYears === yr ? styles.tenureBtnActive : ''}`}
                    onClick={() => setWhatIfYears(yr)}
                  >
                    +{yr}y
                  </button>
                ))}
              </div>
            </div>

            <CompanyCombobox
              companies={rankedCompanies}
              placeholder="Preview an offer (e.g. Anthropic, Jane Street, NVIDIA)..."
              ariaLabel="Preview next offer company"
              onSelect={company => setWhatIfId(company.id)}
            />

            <div className={styles.whatIfSuggestions}>
              <span className={styles.suggestLabel}>Try:</span>
              {quickOfferSuggestions.map(company => (
                <button
                  key={company.id}
                  type="button"
                  className={`${styles.suggestChip} ${whatIfId === company.id ? styles.suggestChipActive : ''}`}
                  onClick={() => setWhatIfId(company.id)}
                >
                  {company.name}
                </button>
              ))}
            </div>

            {whatIfEval && whatIfCompany && (
              <div className={styles.whatIfResult} data-testid="what-if-preview">
                <div className={styles.whatIfTop}>
                  <div className={styles.whatIfCompany}>
                    <Logo company={whatIfCompany} size={26} />
                    <div>
                      <div className={styles.whatIfCompanyName}>{whatIfCompany.name}</div>
                      <div className={styles.whatIfCompanyAura}>
                        Offer Aura {whatIfEval.candidateAura} · +{whatIfYears}y tenure
                      </div>
                    </div>
                  </div>
                  <div className={styles.whatIfBtns}>
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={stops.length >= MAX_CAREER_STOPS}
                      onClick={() => {
                        handleAddStop(whatIfCompany, whatIfYears);
                        setWhatIfId(null);
                      }}
                    >
                      Add to Path
                    </button>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => setWhatIfId(null)}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className={styles.whatIfMetrics}>
                  <div className={styles.whatIfMetric}>
                    <span className={styles.whatIfMetricLabel}>Δ Career Aura</span>
                    <span
                      data-testid="what-if-aura-delta"
                      className={`${styles.whatIfMetricVal} ${
                        whatIfEval.auraDelta > 0
                          ? styles.valUp
                          : whatIfEval.auraDelta < 0
                            ? styles.valDown
                            : ''
                      }`}
                    >
                      {whatIfEval.auraDelta > 0
                        ? `+${whatIfEval.auraDelta}`
                        : whatIfEval.auraDelta < 0
                          ? `−${Math.abs(whatIfEval.auraDelta)}`
                          : '0'}
                    </span>
                    <span className={styles.whatIfMetricSub}>
                      Projected {whatIfEval.projectedAura}
                    </span>
                  </div>

                  <div className={styles.whatIfMetric}>
                    <span className={styles.whatIfMetricLabel}>Δ Percentile</span>
                    <span
                      data-testid="what-if-pct-delta"
                      className={`${styles.whatIfMetricVal} ${
                        whatIfEval.percentileDelta > 0
                          ? styles.valUp
                          : whatIfEval.percentileDelta < 0
                            ? styles.valDown
                            : ''
                      }`}
                    >
                      {whatIfEval.percentileDelta > 0
                        ? `+${whatIfEval.percentileDelta} pts`
                        : whatIfEval.percentileDelta < 0
                          ? `−${Math.abs(whatIfEval.percentileDelta)} pts`
                          : '0 pts'}
                    </span>
                    <span className={styles.whatIfMetricSub}>
                      {hasScore
                        ? `Top ${topPercentFor(score.percentile)}% → Top ${topPercentFor(whatIfEval.projectedPercentile)}%`
                        : `Top ${topPercentFor(whatIfEval.projectedPercentile)}%`}
                    </span>
                  </div>

                  <div className={styles.whatIfMetric}>
                    <span className={styles.whatIfMetricLabel}>Tier Shift</span>
                    <span className={styles.whatIfMetricVal}>
                      {whatIfEval.tierChanged ? (
                        <>
                          <TierEmblem tier={whatIfEval.currentTier} size={20} />
                          <span aria-hidden="true">→</span>
                          <TierEmblem tier={whatIfEval.newTier} size={20} />
                        </>
                      ) : (
                        <>
                          <TierEmblem tier={whatIfEval.newTier} size={20} />
                          <span>{hasScore ? 'Holds' : `Tier ${whatIfEval.newTier}`}</span>
                        </>
                      )}
                    </span>
                    <span className={styles.whatIfMetricSub}>
                      {whatIfEval.tierChanged
                        ? `Moves to Tier ${whatIfEval.newTier}`
                        : `Stays in Tier ${whatIfEval.newTier}`}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Shareable 1200x630 PNG Passport */}
          <CareerPassportCard
            score={score}
            sectors={sectors}
            sharePath={encodedPath}
            onReset={handleReset}
          />
        </div>
      </div>
    </div>
  );
}
