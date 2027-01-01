'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { SectorPill } from '@/components/SectorPill';
import { TrendArrow } from '@/components/leaderboard/TrendArrow';
import { CollectibleCompanyCard } from '@/components/CollectibleCompanyCard';
import { PrestigeHistory, useCompanyHistory } from './PrestigeHistory';
import { supabase } from '@/lib/supabase';
import { useSectors } from '@/lib/sectors-context';
import { TierEmblem } from '@/components/TierEmblem';
import { tierFor } from '@/lib/tier';
import {
  sectorStandings,
  expectedWinRates,
  similarCompanies,
  matchupIntelligence,
  buildDataBrief,
  groupOfficesByMacroRegion,
  isRanked,
  type OfficeRow,
  type PeerMatchup,
} from '@/lib/company';
import { useCountUp } from '@/lib/useCountUp';
import type { StoreState, WorkPolicy } from '@/lib/types';

function OverallRank({ rank }: { rank: number }) {
  return <>#{Math.round(useCountUp(rank))}</>;
}

function Stat({
  value,
  label,
  prefix = '',
  suffix = '',
  of,
  sub,
}: {
  value: number;
  label: string;
  prefix?: string;
  suffix?: string;
  of?: number;
  sub?: string;
}) {
  const n = useCountUp(value);
  return (
    <div className="co-stat">
      <span className="co-stat-val">
        {prefix}
        {Math.round(n).toLocaleString()}
        {suffix}
        {of != null && <span className="co-stat-of"> / {of}</span>}
      </span>
      <span className="co-stat-label">{label}</span>
      {sub && <span className="co-stat-sub">{sub}</span>}
    </div>
  );
}

function policySlug(policy: WorkPolicy): string {
  return policy.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function formatWinPct(prob: number): number {
  return Math.min(99, Math.max(1, Math.round(prob * 100)));
}

function PeerBarRow({ item }: { item: PeerMatchup }) {
  const pct = formatWinPct(item.winProb);
  const tone = pct > 52 ? 'up' : pct < 48 ? 'down' : 'even';
  return (
    <Link href={`/company/${item.company.id}`} className="co-peer">
      <Logo company={item.company} size={24} />
      <span className="co-peer-info">
        <span className="co-peer-name">{item.company.name}</span>
        {item.company.rank != null && (
          <span className="co-peer-rank">#{item.company.rank}</span>
        )}
      </span>
      <span className="co-peer-bar" aria-hidden="true">
        <span className={`co-peer-fill co-peer-fill--${tone}`} style={{ width: `${pct}%` }} />
      </span>
      <span className={`co-peer-pct ${tone}`}>{pct}%</span>
    </Link>
  );
}

// Mirrors the real 2-column layout block for block so nothing shifts when data lands.
function CompanySkeleton() {
  return (
    <div className="co-layout" aria-hidden="true">
      <div className="co-main">
        <header className="co-head">
          <div className="skeleton" style={{ width: 170, height: 12 }} />
          <div className="co-head-row" style={{ marginTop: 12 }}>
            <div className="co-head-title-group">
              <div className="skeleton" style={{ width: 210, height: 30 }} />
              <div className="skeleton" style={{ width: 32, height: 32, borderRadius: 7 }} />
            </div>
            <div className="skeleton" style={{ width: 160, height: 28 }} />
          </div>
        </header>

        <section className="co-section">
          <div className="skeleton" style={{ width: 96, height: 11, marginBottom: 14 }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="skeleton" style={{ width: '92%', height: 14 }} />
            <div className="skeleton" style={{ width: '84%', height: 14 }} />
            <div className="skeleton" style={{ width: '88%', height: 14 }} />
          </div>
        </section>

        <section className="co-section">
          <div className="co-stats">
            {[78, 86, 68, 64].map((w, i) => (
              <div className="co-stat" key={i}>
                <div className="skeleton" style={{ width: w, height: 26 }} />
                <div className="skeleton" style={{ width: w * 0.8, height: 10 }} />
              </div>
            ))}
          </div>
          <div className="co-meta-grid" style={{ marginTop: 18 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="co-meta-card" key={i}>
                <div className="skeleton" style={{ width: 54, height: 10 }} />
                <div className="skeleton" style={{ width: 88, height: 16, marginTop: 6 }} />
              </div>
            ))}
          </div>
        </section>

        <section className="co-section">
          <div className="co-chart-head">
            <div className="skeleton" style={{ width: 120, height: 11 }} />
            <div className="skeleton" style={{ width: 140, height: 18 }} />
          </div>
          <div className="skeleton" style={{ height: 204 }} />
        </section>
      </div>

      <aside className="co-rail">
        <div className="company-card--skeleton" style={{ minHeight: 356 }} />
        <div className="co-rail-card">
          <div className="skeleton" style={{ width: 90, height: 11 }} />
          <div className="skeleton" style={{ width: '100%', height: 13, marginTop: 10 }} />
          <div className="skeleton" style={{ width: '85%', height: 13, marginTop: 6 }} />
          <div className="skeleton" style={{ width: '100%', height: 38, marginTop: 14, borderRadius: 7 }} />
        </div>
        <div className="co-rail-card">
          <div className="skeleton" style={{ width: 110, height: 11, marginBottom: 12 }} />
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="co-rival-row" key={i}>
              <div className="skeleton" style={{ width: 26, height: 26, borderRadius: 5 }} />
              <div className="skeleton" style={{ flex: 1, height: 14 }} />
              <div className="skeleton" style={{ width: 44, height: 14 }} />
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

function useOffices(companyId: string) {
  const [offices, setOffices] = useState<OfficeRow[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    supabase
      .from('company_offices')
      .select('city, region, macro_region, country, is_hq')
      .eq('company_id', companyId)
      .order('is_hq', { ascending: false })
      .then(({ data }) => {
        if (!cancelled) setOffices((data ?? []) as OfficeRow[]);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId]);
  return offices;
}

function formatOfficeLocation(office: OfficeRow): string {
  const parts: string[] = [office.city];
  if (office.region && office.region.trim() && office.region.toLowerCase() !== office.city.toLowerCase()) {
    parts.push(office.region.trim());
  } else if (office.country && office.country.trim()) {
    parts.push(office.country.trim());
  }
  return parts.join(', ');
}

export function CompanyScreen({ id, state }: { id: string; state: StoreState }) {
  const sectors = useSectors();
  const offices = useOffices(id);
  const history = useCompanyHistory(id);
  const company = state.companies[id];

  const sectorLabel = useMemo(
    () => (sid: string) => sectors.find(s => s.id === sid)?.label ?? sid,
    [sectors],
  );

  const standings = useMemo(
    () => (company ? sectorStandings(company, state.companies) : []),
    [company, state.companies],
  );

  const winSummary = useMemo(
    () => (company ? expectedWinRates(company, state.companies) : null),
    [company, state.companies],
  );

  const brief = useMemo(
    () => (company ? buildDataBrief(company, state.companies, sectorLabel) : null),
    [company, state.companies, sectorLabel],
  );

  const rivals = useMemo(
    () => (company ? similarCompanies(company, state.companies, 5) : []),
    [company, state.companies],
  );

  const intel = useMemo(
    () => (company ? matchupIntelligence(company, state.companies) : null),
    [company, state.companies],
  );

  const officeGroups = useMemo(
    () => (offices ? groupOfficesByMacroRegion(offices) : []),
    [offices],
  );

  // Hold the whole page until every source has landed — the board, this
  // company's history, and its offices — so the page never assembles in pieces.
  if (!state.loaded || history.loading || offices == null) return <CompanySkeleton />;
  if (!company) {
    return (
      <div className="co-page co-missing">
        <h1>No such company</h1>
        <Link href="/board" className="lb-suggest-btn">
          Back to the board
        </Link>
      </div>
    );
  }

  const ranked = isRanked(company);
  const primaryStanding = standings[0] ?? null;
  const primarySectorLabel = primaryStanding ? sectorLabel(primaryStanding.sectorId) : null;
  const overallRank = winSummary?.overallRank ?? company.rank;
  const aboutText = company.description?.trim() || company.tagline;
  const employeesDisplay =
    company.employeeBand ??
    (company.employeeCount != null ? company.employeeCount.toLocaleString() : '—');
  const fieldWinPct = winSummary?.vsField != null ? Math.round(winSummary.vsField * 100) : null;
  const sectorWinPct =
    winSummary?.vsPrimarySector != null ? Math.round(winSummary.vsPrimarySector * 100) : null;
  const coreFocus = (company.coreFocus ?? []).filter(Boolean);

  return (
    <div className="co-layout">
      {/* ── Left Column: Editorial Intelligence ──────────────────────── */}
      <div className="co-main">
        {/* 1. Breadcrumbs & Header */}
        <header className="co-head">
          <nav className="co-breadcrumb" aria-label="Breadcrumb">
            <Link href="/board" className="co-breadcrumb-link">
              Board
            </Link>
            {primarySectorLabel && (
              <>
                <span className="co-breadcrumb-sep" aria-hidden="true">
                  ›
                </span>
                <span className="co-breadcrumb-sector">{primarySectorLabel}</span>
              </>
            )}
            <span className="co-breadcrumb-sep" aria-hidden="true">
              ›
            </span>
            <span className="co-breadcrumb-current" aria-current="page">
              {company.name}
            </span>
          </nav>

          <div className="co-head-row">
            <div className="co-head-title-group">
              <h1 className="co-name">{company.name}</h1>
              {ranked && overallRank != null && (
                <TierEmblem tier={tierFor(overallRank)} size={32} className="co-tier" />
              )}
            </div>

            <div className="co-head-rankbar">
              {ranked && overallRank != null ? (
                <>
                  <div className="co-rank-inline">
                    <span className="co-rank-num">
                      <OverallRank rank={overallRank} />
                    </span>
                    <span className="co-rank-label">overall</span>
                    {primaryStanding && primarySectorLabel && (
                      <>
                        <span className="co-rank-dot" aria-hidden="true">
                          ·
                        </span>
                        <span className="co-rank-sector">
                          #{primaryStanding.rank} in {primarySectorLabel}
                        </span>
                      </>
                    )}
                  </div>
                  <span className="co-delta-badge" aria-label="24 hour Aura movement">
                    <TrendArrow value={company.delta24h} />
                    <span className="co-delta-period">24h</span>
                  </span>
                </>
              ) : (
                <span className="co-unranked-pill">Unranked</span>
              )}
            </div>
          </div>

          {company.sectors.length > 0 && (
            <div className="co-tags">
              {company.sectors.map(sid => (
                <SectorPill key={sid} sectorId={sid} size="sm" />
              ))}
            </div>
          )}
        </header>

        {!ranked && (
          <div className="co-unranked">
            Not enough votes yet. {company.name} joins the board after the next hourly ranking run.
          </div>
        )}

        {/* 2. 3-Bullet Data Brief */}
        {brief && (
          <section className="co-section co-brief-section" aria-labelledby="co-brief-heading">
            <div className="co-section-head">
              <h2 id="co-brief-heading" className="co-section-title">
                Data brief
              </h2>
              <span className="co-section-meta">Live rankings snapshot</span>
            </div>
            <ul className="co-brief-list">
              {brief.map((line, idx) => (
                <li key={idx} className="co-brief-item">
                  {line}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* 3. Key Stats & Career Context */}
        <section className="co-section co-context-section" aria-labelledby="co-context-heading">
          <div className="co-section-head">
            <h2 id="co-context-heading" className="co-section-title">
              Key stats &amp; career context
            </h2>
            {winSummary?.topPercent != null && ranked && (
              <span className="co-section-meta">Top {winSummary.topPercent}% of ranked field</span>
            )}
          </div>

          {ranked && (
            <div className="co-stats">
              <Stat value={Math.round(company.elo)} label="Prestige" />
              {standings.map(s => (
                <Stat
                  key={s.sectorId}
                  value={s.rank}
                  of={s.total}
                  prefix="#"
                  label={`in ${sectorLabel(s.sectorId)}`}
                />
              ))}
              {fieldWinPct != null && (
                <Stat
                  value={fieldWinPct}
                  suffix="%"
                  label="Exp. win (field)"
                  sub={
                    sectorWinPct != null && primarySectorLabel
                      ? `${sectorWinPct}% vs ${primarySectorLabel}`
                      : undefined
                  }
                />
              )}
              <Stat value={company.games} label="Matchups" />
            </div>
          )}

          <dl className="co-meta-grid">
            <div className="co-meta-card">
              <dt className="co-meta-label">Stage</dt>
              <dd className="co-meta-value">
                {company.stage ? (
                  <span className={`stage-tag stage-tag--${company.stage.toLowerCase()}`}>
                    {company.stage}
                  </span>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div className="co-meta-card">
              <dt className="co-meta-label">HQ</dt>
              <dd className="co-meta-value">{company.hqCity ?? '—'}</dd>
            </div>
            <div className="co-meta-card">
              <dt className="co-meta-label">Founded</dt>
              <dd className="co-meta-value co-meta-value--mono">
                {company.foundedYear != null ? company.foundedYear : '—'}
              </dd>
            </div>
            <div className="co-meta-card">
              <dt className="co-meta-label">Employees</dt>
              <dd className="co-meta-value co-meta-value--mono">{employeesDisplay}</dd>
            </div>
            <div className="co-meta-card">
              <dt className="co-meta-label">Valuation</dt>
              <dd className="co-meta-value co-meta-value--mono">{company.valuation ?? '—'}</dd>
            </div>
            <div className="co-meta-card">
              <dt className="co-meta-label">Expected Win Rate</dt>
              <dd className="co-meta-value co-meta-value--mono">
                {fieldWinPct != null ? (
                  <span className="co-winrate-pair">
                    <span>{fieldWinPct}% field</span>
                    {sectorWinPct != null && primarySectorLabel && (
                      <span className="co-winrate-sector">· {sectorWinPct}% sector</span>
                    )}
                  </span>
                ) : (
                  '—'
                )}
              </dd>
            </div>
          </dl>

          {(company.workPolicy || coreFocus.length > 0) && (
            <div className="co-career-tags">
              {company.workPolicy && (
                <div className="co-career-group">
                  <span className="co-career-label">Work policy</span>
                  <span className={`co-policy-pill co-policy-pill--${policySlug(company.workPolicy)}`}>
                    {company.workPolicy}
                  </span>
                </div>
              )}
              {coreFocus.length > 0 && (
                <div className="co-career-group co-career-group--grow">
                  <span className="co-career-label">Core focus</span>
                  <div className="co-focus-list">
                    {coreFocus.map(tag => (
                      <span key={tag} className="co-focus-tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 4. Matchup Intelligence ("Rivals & Matchups") */}
        {ranked && intel && (
          <section className="co-section co-matchups-section" aria-labelledby="co-matchups-heading">
            <div className="co-section-head">
              <h2 id="co-matchups-heading" className="co-section-title">
                Rivals &amp; Matchups
              </h2>
              <span className="co-section-meta">Bradley-Terry head-to-head</span>
            </div>

            {intel.tossUps.length > 0 && (
              <div className="co-tossup-block">
                <div className="co-subhead">
                  <h3 className="co-subsection-title">Toss-up rivals</h3>
                  <span className="co-subhead-pill">
                    {intel.tossUpsExact ? '45–55% predicted win rate' : 'Closest contested matchups'}
                  </span>
                </div>
                <div className="co-tossup-grid">
                  {intel.tossUps.map(item => {
                    const pct = formatWinPct(item.winProb);
                    return (
                      <Link
                        href={`/company/${item.company.id}`}
                        key={item.company.id}
                        className="co-tossup-card"
                      >
                        <div className="co-tossup-top">
                          <Logo company={item.company} size={24} />
                          <div className="co-tossup-name-wrap">
                            <span className="co-tossup-name">{item.company.name}</span>
                            {item.company.rank != null && (
                              <span className="co-tossup-rank">#{item.company.rank}</span>
                            )}
                          </div>
                          <span className="co-tossup-pct">{pct}%</span>
                        </div>
                        <div className="co-tossup-meter" aria-hidden="true">
                          <span className="co-tossup-midline" />
                          <span className="co-tossup-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="co-matchup-split">
              <div className="co-matchup-col">
                <h3 className="co-subsection-title">Model favors {company.name} over</h3>
                <div className="co-peers-list">
                  {intel.favored.length > 0 ? (
                    intel.favored.map(item => <PeerBarRow key={item.company.id} item={item} />)
                  ) : (
                    <p className="co-empty-hint">No favored matchups recorded yet.</p>
                  )}
                </div>
              </div>

              <div className="co-matchup-col">
                <h3 className="co-subsection-title">Toughest matchups</h3>
                <div className="co-peers-list">
                  {intel.toughest.map(item => (
                    <PeerBarRow key={item.company.id} item={item} />
                  ))}
                </div>
              </div>
            </div>

            <p className="co-note">
              Predicted from the Bradley-Terry index.{' '}
              <Link href="/methodology">How rankings work</Link>
            </p>
          </section>
        )}

        {/* 5. Upgraded Prestige History */}
        {ranked && <PrestigeHistory history={history} />}

        {/* 6. Global Office Hubs */}
        {officeGroups.length > 0 && (
          <section className="co-section co-offices-section" aria-labelledby="co-offices-heading">
            <div className="co-section-head">
              <h2 id="co-offices-heading" className="co-section-title">
                Global office hubs
              </h2>
              <span className="co-section-meta">
                {offices.length} {offices.length === 1 ? 'hub' : 'hubs'} · {officeGroups.length}{' '}
                {officeGroups.length === 1 ? 'region' : 'regions'}
              </span>
            </div>
            <div className="co-office-regions">
              {officeGroups.map(group => (
                <div key={group.region} className="co-office-region">
                  <div className="co-office-region-head">
                    <h3 className="co-office-region-title">{group.region}</h3>
                    <span className="co-office-region-count">{group.offices.length}</span>
                  </div>
                  <div className="co-offices">
                    {group.offices.map((o, idx) => (
                      <span
                        className={`co-office${o.is_hq ? ' co-office--hq' : ''}`}
                        key={`${o.city}-${o.country ?? idx}`}
                      >
                        <span>{formatOfficeLocation(o)}</span>
                        {o.is_hq && <span className="co-hq">HQ</span>}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* ── Right Sticky Rail ────────────────────────────────────────── */}
      <aside className="co-rail" aria-label={`${company.name} profile sidebar`}>
        {/* 1. Interactive Three.js Collectible Card */}
        <div className="co-rail-collectible">
          <CollectibleCompanyCard
            company={company}
            variant="detail"
            showTier={ranked}
            rank={overallRank}
          />
        </div>

        {/* 2. About, Website & 3. Direct Vote CTA */}
        <section className="co-rail-card co-rail-about" aria-labelledby="co-about-heading">
          <h2 id="co-about-heading" className="co-section-title">
            About
          </h2>
          <p className="co-about-text">{aboutText}</p>
          {company.fundingSummary && (
            <p className="co-funding-note">{company.fundingSummary}</p>
          )}
          {company.websiteUrl && (
            <a
              href={company.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="co-website"
            >
              {company.websiteUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
              <span className="co-website-arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          )}
          <Link
            href={`/?company=${encodeURIComponent(company.id)}`}
            className="co-vote-cta"
          >
            <span>Put {company.name} in a matchup</span>
            <span className="co-vote-cta-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        </section>

        {/* 4. Closest Rivals / Similar Companies */}
        {rivals.length > 0 && (
          <section className="co-rail-card co-rail-rivals" aria-labelledby="co-rivals-heading">
            <div className="co-rail-card-head">
              <h2 id="co-rivals-heading" className="co-section-title">
                Closest rivals
              </h2>
              <span className="co-rail-hint">Win % · 24h</span>
            </div>
            <div className="co-rivals-list">
              {rivals.map(r => {
                const pct = formatWinPct(r.winProb);
                const tone = pct > 52 ? 'up' : pct < 48 ? 'down' : 'even';
                return (
                  <Link
                    href={`/company/${r.company.id}`}
                    key={r.company.id}
                    className="co-rival-row"
                  >
                    <Logo company={r.company} size={26} />
                    <div className="co-rival-meta">
                      <span className="co-rival-name">{r.company.name}</span>
                      <span className="co-rival-sub">
                        {r.company.rank != null ? `#${r.company.rank}` : '—'}
                        {' · '}
                        {Math.round(r.company.elo).toLocaleString()}
                      </span>
                    </div>
                    <div className="co-rival-metrics">
                      <span className={`co-rival-win ${tone}`}>{pct}%</span>
                      <TrendArrow value={r.company.delta24h} />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </aside>
    </div>
  );
}
