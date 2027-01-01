'use client';

import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useShell } from '@/components/Shell';
import { TierEmblem } from '@/components/TierEmblem';
import { tierFor } from '@/lib/tier';
import {
  DEFAULT_SITE_ORIGIN,
  buildBadgeUrl,
  buildHtmlSnippet,
  buildMarkdownSnippet,
  renderPrestigeBadge,
  type BadgeShow,
  type BadgeStyle,
  type BadgeTheme,
} from '@/lib/badge';
import type { CompanyState } from '@/lib/types';
import styles from './badges.module.css';

const STYLE_OPTIONS: { value: BadgeStyle; label: string }[] = [
  { value: 'editorial', label: 'Editorial' },
  { value: 'flat', label: 'Flat' },
  { value: 'compact', label: 'Compact' },
];

const THEME_OPTIONS: { value: BadgeTheme; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const SHOW_OPTIONS: { value: BadgeShow; label: string }[] = [
  { value: 'full', label: 'Full' },
  { value: 'rank', label: 'Rank' },
  { value: 'aura', label: 'Aura' },
  { value: 'tier', label: 'Tier' },
];

type CopyKey = 'markdown' | 'html' | 'url';

function sortCompanies(companies: Record<string, CompanyState>): CompanyState[] {
  return Object.values(companies).sort((a, b) => {
    const aRanked = a.rank !== null;
    const bRanked = b.rank !== null;
    if (aRanked !== bRanked) return aRanked ? -1 : 1;
    if (a.rank !== null && b.rank !== null && a.rank !== b.rank) {
      return a.rank - b.rank;
    }
    return b.elo - a.elo || a.name.localeCompare(b.name);
  });
}

export function BadgesScreen() {
  const { state } = useShell();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [style, setStyle] = useState<BadgeStyle>('editorial');
  const [theme, setTheme] = useState<BadgeTheme>('light');
  const [show, setShow] = useState<BadgeShow>('full');
  const [delta, setDelta] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<CopyKey | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const orderedCompanies = useMemo(
    () => sortCompanies(state.companies),
    [state.companies],
  );

  const filteredCompanies = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orderedCompanies;
    return orderedCompanies.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q),
    );
  }, [orderedCompanies, query]);

  const selectedCompany: CompanyState | null = useMemo(() => {
    if (selectedId && state.companies[selectedId]) {
      return state.companies[selectedId];
    }
    return orderedCompanies[0] ?? null;
  }, [selectedId, state.companies, orderedCompanies]);

  const badgeOptions = useMemo(
    () => ({ style, theme, show, delta }),
    [style, theme, show, delta],
  );

  const badgeData = useMemo(() => {
    if (!selectedCompany) return null;
    return {
      id: selectedCompany.id,
      name: selectedCompany.name,
      elo: Math.round(selectedCompany.elo),
      rank: selectedCompany.rank,
      delta24h: selectedCompany.delta24h,
    };
  }, [selectedCompany]);

  const previewSvgDataUri = useMemo(() => {
    if (!badgeData) return null;
    const svg = renderPrestigeBadge(badgeData, badgeOptions);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [badgeData, badgeOptions]);

  const snippets = useMemo(() => {
    if (!selectedCompany) {
      return { markdown: '', html: '', url: '' };
    }
    const target = { id: selectedCompany.id, name: selectedCompany.name };
    return {
      markdown: buildMarkdownSnippet(target, badgeOptions, DEFAULT_SITE_ORIGIN),
      html: buildHtmlSnippet(target, badgeOptions, DEFAULT_SITE_ORIGIN),
      url: buildBadgeUrl(target.id, badgeOptions, DEFAULT_SITE_ORIGIN),
    };
  }, [selectedCompany, badgeOptions]);

  const handleCopy = useCallback(async (key: CopyKey, value: string) => {
    if (!value) return;
    let copiedOk = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        copiedOk = true;
      }
    } catch {
      copiedOk = false;
    }

    if (!copiedOk && typeof document !== 'undefined') {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        copiedOk = document.execCommand('copy');
      } catch {
        copiedOk = false;
      }
      document.body.removeChild(area);
    }

    if (copiedOk) {
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    }
  }, []);

  const selectedTier =
    selectedCompany?.rank != null ? tierFor(selectedCompany.rank) : null;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/board" className={styles.backLink}>
          ← Board
        </Link>
        <div className={styles.eyebrowRow}>
          <span className={styles.eyebrow}>Live SVG Badges</span>
          <span className={styles.endpointHint}>GET /api/badge/[id]</span>
        </div>
        <h1 className={styles.title}>Embeddable Prestige Badges</h1>
        <p className={styles.subtitle}>
          Drop a live TierBoard ranking badge into your GitHub README, career page, or docs.
          Served as crisp vector SVG with calibrated sRGB colors and cached at the edge.
        </p>
      </header>

      <div className={styles.layout}>
        {/* Left: Configurator controls */}
        <section className={styles.panel} aria-label="Badge configurator">
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <label htmlFor="badge-company-search" className={styles.label}>
                Company
              </label>
              <span className={styles.countBadge}>
                {filteredCompanies.length} shown
              </span>
            </div>

            <div className={styles.searchWrap}>
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="7"
                  cy="7"
                  r="5.25"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M11 11L14.2 14.2"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
              <input
                id="badge-company-search"
                type="text"
                className={styles.searchInput}
                placeholder="Search companies..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className={styles.clearBtn}
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>

            <div
              className={styles.companyList}
              role="listbox"
              aria-label="Select a company"
            >
              {!state.loaded ? (
                <>
                  <div className={`skeleton ${styles.skeletonRow}`} />
                  <div className={`skeleton ${styles.skeletonRow}`} />
                  <div className={`skeleton ${styles.skeletonRow}`} />
                  <div className={`skeleton ${styles.skeletonRow}`} />
                </>
              ) : filteredCompanies.length === 0 ? (
                <div className={styles.emptyList}>No matching companies</div>
              ) : (
                filteredCompanies.map((company) => {
                  const isActive = selectedCompany?.id === company.id;
                  return (
                    <button
                      key={company.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`${styles.companyOption} ${
                        isActive ? styles.companyOptionActive : ''
                      }`}
                      onClick={() => setSelectedId(company.id)}
                    >
                      <span className={styles.companyOptionLeft}>
                        <span className={styles.optionRank}>
                          {company.rank != null ? `#${company.rank}` : '—'}
                        </span>
                        <span className={styles.optionName}>{company.name}</span>
                      </span>
                      <span className={styles.optionMeta}>
                        {company.rank != null
                          ? `${Math.round(company.elo)} Aura`
                          : 'Unranked'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className={styles.section}>
            <span className={styles.label}>Style</span>
            <div className={styles.segmented} role="group" aria-label="Badge style">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={style === opt.value}
                  className={`${styles.segBtn} ${
                    style === opt.value ? styles.segBtnActive : ''
                  }`}
                  onClick={() => setStyle(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.section}>
            <span className={styles.label}>Theme</span>
            <div className={styles.segmented} role="group" aria-label="Badge theme">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={theme === opt.value}
                  className={`${styles.segBtn} ${
                    theme === opt.value ? styles.segBtnActive : ''
                  }`}
                  onClick={() => setTheme(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.section}>
            <span className={styles.label}>Metric</span>
            <div className={styles.segmented} role="group" aria-label="Badge metric">
              {SHOW_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={show === opt.value}
                  className={`${styles.segBtn} ${
                    show === opt.value ? styles.segBtnActive : ''
                  }`}
                  onClick={() => setShow(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.section}>
            <span className={styles.label}>24h Delta</span>
            <div className={styles.segmented} role="group" aria-label="24h delta">
              <button
                type="button"
                aria-pressed={!delta}
                className={`${styles.segBtn} ${!delta ? styles.segBtnActive : ''}`}
                onClick={() => setDelta(false)}
              >
                Off
              </button>
              <button
                type="button"
                aria-pressed={delta}
                className={`${styles.segBtn} ${delta ? styles.segBtnActive : ''}`}
                onClick={() => setDelta(true)}
              >
                Show 24h
              </button>
            </div>
          </div>
        </section>

        {/* Right: Dual README Preview + Embed Snippets */}
        <div className={styles.rightCol}>
          <section className={styles.panel} aria-label="Live badge preview">
            {selectedCompany && (
              <div className={styles.selectedBar}>
                <div className={styles.selectedIdentity}>
                  {selectedTier && <TierEmblem tier={selectedTier} size={24} />}
                  <div>
                    <h2 className={styles.selectedName}>{selectedCompany.name}</h2>
                    <div className={styles.selectedStats}>
                      {selectedCompany.rank != null
                        ? `Rank #${selectedCompany.rank} · ${Math.round(selectedCompany.elo)} Aura`
                        : 'Unranked'}
                    </div>
                  </div>
                </div>
                <Link
                  href={`/company/${selectedCompany.id}`}
                  className={styles.profileLink}
                >
                  View profile →
                </Link>
              </div>
            )}

            <div className={styles.previewGrid}>
              <div
                className={`${styles.readmeFrame} ${styles.readmeLight}`}
                data-testid="preview-frame-light"
              >
                <div className={styles.readmeChrome}>
                  <span>README.md</span>
                  <span>Light surface</span>
                </div>
                <div className={styles.readmeBody}>
                  <h3 className={styles.readmeHeading}>
                    {selectedCompany?.name ?? 'TierBoard'}
                  </h3>
                  <div className={styles.readmeBadgeSlot}>
                    {previewSvgDataUri ? (
                      <img
                        src={previewSvgDataUri}
                        alt={`${selectedCompany?.name ?? 'Company'} live prestige badge preview (light surface)`}
                        className={styles.badgeImg}
                      />
                    ) : (
                      <div className={`skeleton ${styles.skeletonRow}`} style={{ width: 200 }} />
                    )}
                  </div>
                  <p className={styles.readmeCopy}>
                    Community-voted tech prestige index, updated continuously from head-to-head
                    matchups.
                  </p>
                </div>
              </div>

              <div
                className={`${styles.readmeFrame} ${styles.readmeDark}`}
                data-testid="preview-frame-dark"
              >
                <div className={styles.readmeChrome}>
                  <span>README.md</span>
                  <span>Dark surface</span>
                </div>
                <div className={styles.readmeBody}>
                  <h3 className={styles.readmeHeading}>
                    {selectedCompany?.name ?? 'TierBoard'}
                  </h3>
                  <div className={styles.readmeBadgeSlot}>
                    {previewSvgDataUri ? (
                      <img
                        src={previewSvgDataUri}
                        alt={`${selectedCompany?.name ?? 'Company'} live prestige badge preview (dark surface)`}
                        className={styles.badgeImg}
                      />
                    ) : (
                      <div className={`skeleton ${styles.skeletonRow}`} style={{ width: 200 }} />
                    )}
                  </div>
                  <p className={styles.readmeCopy}>
                    Community-voted tech prestige index, updated continuously from head-to-head
                    matchups.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className={styles.panel} aria-label="Embed snippets">
            <div className={styles.snippetsList}>
              <div className={styles.snippetCard}>
                <div className={styles.snippetHeader}>
                  <span className={styles.snippetTitle}>Markdown</span>
                  <button
                    type="button"
                    className={`${styles.copyBtn} ${
                      copiedKey === 'markdown' ? styles.copyBtnCopied : ''
                    }`}
                    onClick={() => handleCopy('markdown', snippets.markdown)}
                    disabled={!snippets.markdown}
                    data-testid="copy-markdown"
                  >
                    {copiedKey === 'markdown' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className={styles.codeBox} data-testid="snippet-markdown">
                  <code>{snippets.markdown || 'Loading…'}</code>
                </pre>
              </div>

              <div className={styles.snippetCard}>
                <div className={styles.snippetHeader}>
                  <span className={styles.snippetTitle}>HTML</span>
                  <button
                    type="button"
                    className={`${styles.copyBtn} ${
                      copiedKey === 'html' ? styles.copyBtnCopied : ''
                    }`}
                    onClick={() => handleCopy('html', snippets.html)}
                    disabled={!snippets.html}
                    data-testid="copy-html"
                  >
                    {copiedKey === 'html' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className={styles.codeBox} data-testid="snippet-html">
                  <code>{snippets.html || 'Loading…'}</code>
                </pre>
              </div>

              <div className={styles.snippetCard}>
                <div className={styles.snippetHeader}>
                  <span className={styles.snippetTitle}>Direct URL</span>
                  <button
                    type="button"
                    className={`${styles.copyBtn} ${
                      copiedKey === 'url' ? styles.copyBtnCopied : ''
                    }`}
                    onClick={() => handleCopy('url', snippets.url)}
                    disabled={!snippets.url}
                    data-testid="copy-url"
                  >
                    {copiedKey === 'url' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className={styles.codeBox} data-testid="snippet-url">
                  <code>{snippets.url || 'Loading…'}</code>
                </pre>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
