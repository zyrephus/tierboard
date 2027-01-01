'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './developers.module.css';

type CodeLang = 'curl' | 'javascript' | 'python';

interface ExplorerPreset {
  id: string;
  label: string;
  path: string;
  description: string;
}

const PRESETS: ExplorerPreset[] = [
  {
    id: 'top5',
    label: '/api/v1/rankings?limit=5',
    path: '/api/v1/rankings?limit=5',
    description: 'Top 5 ranked companies overall',
  },
  {
    id: 'ai5',
    label: '/api/v1/rankings?sector=ai&limit=5',
    path: '/api/v1/rankings?sector=ai&limit=5',
    description: 'Top 5 AI Lab companies',
  },
  {
    id: 'openai',
    label: '/api/v1/companies/openai',
    path: '/api/v1/companies/openai',
    description: 'Full company profile with peers & offices',
  },
];

const QUERY_PARAMS = [
  {
    name: 'sector',
    type: 'string',
    defaultVal: '—',
    desc: 'Filter by sector slug (e.g. ai, quant, bigtech, fintech, hardware).',
  },
  {
    name: 'stage',
    type: 'enum',
    defaultVal: '—',
    desc: 'Public, Late, Growth, Early, Private, or Subsidiary (case-insensitive).',
  },
  {
    name: 'policy',
    type: 'enum',
    defaultVal: '—',
    desc: 'Work policy: In-Office, Hybrid, or Remote (case-insensitive).',
  },
  {
    name: 'tier',
    type: 'enum',
    defaultVal: '—',
    desc: 'Tier cutoff: S (1–20), A (21–50), B (51–100), C (101–200), D (201+).',
  },
  {
    name: 'ranked',
    type: 'boolean',
    defaultVal: 'true',
    desc: 'When true, returns only companies scored by the Bradley-Terry batch. Set false to include unranked companies.',
  },
  {
    name: 'q',
    type: 'string',
    defaultVal: '—',
    desc: 'Case-insensitive search across company name, slug, tagline, and HQ city.',
  },
  {
    name: 'sort',
    type: 'enum',
    defaultVal: 'rank',
    desc: 'Sort order: rank, aura, delta24h, votes, or name.',
  },
  {
    name: 'limit',
    type: 'integer',
    defaultVal: '50',
    desc: 'Page size, clamped between 1 and 500.',
  },
  {
    name: 'offset',
    type: 'integer',
    defaultVal: '0',
    desc: 'Zero-based pagination offset (>= 0).',
  },
];

const SCHEMA_FIELDS = [
  {
    field: 'meta.version',
    type: 'string',
    desc: 'API version identifier ("v1").',
  },
  {
    field: 'meta.model',
    type: 'string',
    desc: 'Ranking model ("bradley-terry"), indexScale (120), and recencyHalfLifeDays (30).',
  },
  {
    field: 'meta.total / returned',
    type: 'integer',
    desc: 'Total matching rows before pagination, and count returned in data[].',
  },
  {
    field: 'meta.updatedAt',
    type: 'string | null',
    desc: 'ISO-8601 timestamp of the latest hourly batch snapshot.',
  },
  {
    field: 'data.rank / tier',
    type: 'number | null',
    desc: 'Overall ordinal rank and S–D tier among ranked companies (null if unranked).',
  },
  {
    field: 'data.aura / indexSe',
    type: 'number',
    desc: 'Public Prestige Index (1500 + 120 × log10(p)) and standard error. Raw strength is never exposed.',
  },
  {
    field: 'data.delta24h / votes',
    type: 'number',
    desc: '24-hour Aura change, total pairwise votes, wins, losses, and games.',
  },
  {
    field: 'data.sectorStandings',
    type: 'array (detail)',
    desc: 'Per-sector rank and ranked peer count on /api/v1/companies/:id.',
  },
  {
    field: 'data.expectedWinVsField',
    type: 'number | null (detail)',
    desc: 'Mean Bradley-Terry win probability against all other ranked companies.',
  },
  {
    field: 'data.closestPeers',
    type: 'array (detail)',
    desc: 'Top 5 nearest ranked peers with pairwise winProbability.',
  },
  {
    field: 'data.offices',
    type: 'array (detail)',
    desc: 'Allowlisted office locations: city, region, macroRegion, country, isHq.',
  },
];

function buildSnippet(lang: CodeLang, path: string): string {
  const fullUrl = `https://tierboard.xyz${path}`;
  if (lang === 'curl') {
    return `curl -sS "${fullUrl}" \\\n  -H "Accept: application/json"`;
  }
  if (lang === 'javascript') {
    return [
      `const res = await fetch("${fullUrl}");`,
      `if (!res.ok) throw new Error(\`HTTP \${res.status}\`);`,
      `const { meta, data } = await res.json();`,
      `console.log(meta.model, data);`,
    ].join('\n');
  }
  return [
    `import requests`,
    ``,
    `res = requests.get("${fullUrl}", timeout=10)`,
    `res.raise_for_status()`,
    `payload = res.json()`,
    `print(payload["meta"]["model"], payload["data"])`,
  ].join('\n');
}

interface ExplorerResult {
  status: number;
  statusText: string;
  latencyMs: number;
  etag: string | null;
  apiVersion: string | null;
  body: string;
  ok: boolean;
}

export function DevelopersScreen() {
  const [selectedPreset, setSelectedPreset] = useState<ExplorerPreset>(PRESETS[0]);
  const [lang, setLang] = useState<CodeLang>('curl');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ExplorerResult | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const snippet = useMemo(
    () => buildSnippet(lang, selectedPreset.path),
    [lang, selectedPreset.path],
  );

  const runExplorer = useCallback(async (preset: ExplorerPreset) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    const started = performance.now();
    try {
      const res = await fetch(preset.path, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (abortControllerRef.current !== controller) return;
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      const text = await res.text();
      if (abortControllerRef.current !== controller) return;
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // Keep raw body if non-JSON
      }
      setResult({
        status: res.status,
        statusText: res.statusText || (res.ok ? 'OK' : 'Error'),
        latencyMs,
        etag: res.headers.get('etag'),
        apiVersion: res.headers.get('x-tierboard-api-version'),
        body: formatted,
        ok: res.ok,
      });
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        return;
      }
      if (abortControllerRef.current !== controller) return;
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      setResult({
        status: 0,
        statusText: 'Network Error',
        latencyMs,
        etag: null,
        apiVersion: null,
        body: JSON.stringify(
          {
            error: {
              code: 'network_error',
              message: err instanceof Error ? err.message : 'Request failed.',
            },
          },
          null,
          2,
        ),
        ok: false,
      });
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleSelectPreset = (preset: ExplorerPreset) => {
    setSelectedPreset(preset);
    void runExplorer(preset);
  };

  const handleCopy = async () => {
    let didCopy = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(snippet);
        didCopy = true;
      }
    } catch {
      didCopy = false;
    }

    if (!didCopy && typeof document !== 'undefined') {
      const area = document.createElement('textarea');
      area.value = snippet;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        didCopy = document.execCommand('copy');
      } catch {
        didCopy = false;
      }
      document.body.removeChild(area);
    }

    if (didCopy) {
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 1800);
    }
  };

  return (
    <div className={styles.page}>
      {/* Hero */}
      <header className={styles.hero}>
        <div className={styles.eyebrowRow}>
          <span className={styles.eyebrow}>
            <span>Public API Reference</span>
            <span className={styles.versionPill}>v1 · Read-Only</span>
          </span>
          <Link href="/board" className={styles.backLink}>
            ← Back to Board
          </Link>
        </div>
        <h1 className={styles.headline}>TierBoard JSON API</h1>
        <p className={styles.lede}>
          Open, unauthenticated read-only JSON endpoints for TierBoard&apos;s
          Bradley-Terry tech company prestige rankings. Built for researchers,
          dashboards, bots, and editorial charts with CORS enabled and weak
          ETag caching out of the box.
        </p>

        <div className={styles.metaStrip}>
          <div className={styles.metaCard}>
            <span className={styles.metaKey}>Base URL</span>
            <span className={styles.metaVal}>https://tierboard.xyz/api/v1</span>
          </div>
          <div className={styles.metaCard}>
            <span className={styles.metaKey}>Authentication</span>
            <span className={styles.metaVal}>None (Public Read-Only)</span>
          </div>
          <div className={styles.metaCard}>
            <span className={styles.metaKey}>Caching</span>
            <span className={styles.metaVal}>s-maxage=60 · ETag / 304</span>
          </div>
          <div className={styles.metaCard}>
            <span className={styles.metaKey}>Version Header</span>
            <span className={styles.metaVal}>X-TierBoard-API-Version: 1</span>
          </div>
        </div>
      </header>

      {/* Endpoints */}
      <section className={styles.section} aria-labelledby="endpoints-heading">
        <div className={styles.sectionHead}>
          <div>
            <div className={styles.sectionLabel}>01 · Endpoints</div>
            <h2 id="endpoints-heading" className={styles.sectionTitle}>
              Available Resources
            </h2>
          </div>
        </div>

        <div className={styles.endpointGrid}>
          <article className={styles.card}>
            <div className={styles.endpointLine}>
              <span className={styles.methodBadge}>GET</span>
              <code className={styles.endpointPath}>/api/v1/rankings</code>
            </div>
            <p className={styles.cardDesc}>
              Paginated, filterable leaderboard of companies with overall rank,
              tier, Aura index, 24h movement, vote totals, and metadata.
            </p>
            <div className={styles.headerPills}>
              <span className={styles.headerPill}>CORS: *</span>
              <span className={styles.headerPill}>ETag / 304</span>
              <span className={styles.headerPill}>OPTIONS Preflight</span>
            </div>
          </article>

          <article className={styles.card}>
            <div className={styles.endpointLine}>
              <span className={styles.methodBadge}>GET</span>
              <code className={styles.endpointPath}>/api/v1/companies/:id</code>
            </div>
            <p className={styles.cardDesc}>
              Single company profile including sector standings, expected win
              rate vs. the field, top 5 closest peers with pairwise win
              probabilities, and office locations.
            </p>
            <div className={styles.headerPills}>
              <span className={styles.headerPill}>Slug: ^[a-z0-9_-]{'{1,80}'}$</span>
              <span className={styles.headerPill}>404 Structured Error</span>
              <span className={styles.headerPill}>ETag / 304</span>
            </div>
          </article>
        </div>
      </section>

      {/* Live Response Explorer */}
      <section className={styles.section} aria-labelledby="explorer-heading">
        <div className={styles.sectionHead}>
          <div>
            <div className={styles.sectionLabel}>02 · Interactive Sandbox</div>
            <h2 id="explorer-heading" className={styles.sectionTitle}>
              Live Response Explorer
            </h2>
          </div>
        </div>
        <p className={styles.sectionSub}>
          Select a preset or run a live <code className={styles.inlineCode}>fetch()</code>{' '}
          against this deployment to inspect status codes, latency, and the JSON envelope.
        </p>

        <div className={styles.explorer} data-testid="live-response-explorer">
          <div className={styles.explorerTop}>
            <div className={styles.presetGroup} role="group" aria-label="API presets">
              {PRESETS.map((preset) => {
                const active = preset.id === selectedPreset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`${styles.presetBtn} ${active ? styles.presetBtnActive : ''}`}
                    onClick={() => handleSelectPreset(preset)}
                    aria-pressed={active}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className={styles.runBtn}
              onClick={() => void runExplorer(selectedPreset)}
              disabled={loading}
            >
              {loading ? 'Fetching…' : 'Run request'}
            </button>
          </div>

          <div className={styles.explorerBar}>
            <div className={styles.explorerUrl}>
              <span className={styles.methodBadge}>GET</span>
              <span>{selectedPreset.path}</span>
            </div>
            <div className={styles.explorerMetrics} data-testid="explorer-metrics">
              {result ? (
                <>
                  <span
                    className={result.ok ? styles.statusOk : styles.statusErr}
                    data-testid="explorer-status"
                  >
                    {result.status} {result.statusText}
                  </span>
                  <span data-testid="explorer-latency">{result.latencyMs} ms</span>
                  {result.etag && <span>ETag {result.etag}</span>}
                </>
              ) : (
                <span className={styles.statusIdle} data-testid="explorer-status">
                  Ready · Click Run request
                </span>
              )}
            </div>
          </div>

          <pre className={styles.jsonPre} data-testid="explorer-response">
            <code>
              {result
                ? result.body
                : '// Click a preset or "Run request" to inspect the live JSON response.'}
            </code>
          </pre>
        </div>
      </section>

      {/* Code Examples */}
      <section className={styles.section} aria-labelledby="examples-heading">
        <div className={styles.sectionHead}>
          <div>
            <div className={styles.sectionLabel}>03 · Quickstart</div>
            <h2 id="examples-heading" className={styles.sectionTitle}>
              Code Examples
            </h2>
          </div>
        </div>

        <div className={styles.codeCard}>
          <div className={styles.codeBar}>
            <div className={styles.langTabs} role="tablist" aria-label="Code language">
              {(['curl', 'javascript', 'python'] as const).map((tab) => {
                const label =
                  tab === 'curl' ? 'curl' : tab === 'javascript' ? 'JavaScript' : 'Python';
                const active = lang === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`${styles.langTab} ${active ? styles.langTabActive : ''}`}
                    onClick={() => setLang(tab)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className={`${styles.copyBtn} ${copied ? styles.copyBtnCopied : ''}`}
              onClick={() => void handleCopy()}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className={styles.codePre} data-testid="code-snippet">
            <code>{snippet}</code>
          </pre>
        </div>
      </section>

      {/* Query Parameters */}
      <section className={styles.section} aria-labelledby="params-heading">
        <div className={styles.sectionHead}>
          <div>
            <div className={styles.sectionLabel}>04 · Query Parameters</div>
            <h2 id="params-heading" className={styles.sectionTitle}>
              GET /api/v1/rankings
            </h2>
          </div>
        </div>
        <p className={styles.sectionSub}>
          Invalid enum or integer values return HTTP{' '}
          <code className={styles.inlineCode}>400</code> with{' '}
          <code className={styles.inlineCode}>
            {'{ error: { code: "invalid_parameter", parameter, message } }'}
          </code>
          .
        </p>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Type</th>
                <th>Default</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              {QUERY_PARAMS.map((param) => (
                <tr key={param.name}>
                  <td>
                    <span className={styles.paramName}>{param.name}</span>
                  </td>
                  <td>
                    <span className={styles.typeTag}>{param.type}</span>
                  </td>
                  <td>
                    <code className={styles.inlineCode}>{param.defaultVal}</code>
                  </td>
                  <td>{param.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Response Schema */}
      <section className={styles.section} aria-labelledby="schema-heading">
        <div className={styles.sectionHead}>
          <div>
            <div className={styles.sectionLabel}>05 · Response Schema</div>
            <h2 id="schema-heading" className={styles.sectionTitle}>
              Allowlisted JSON Envelope
            </h2>
          </div>
        </div>
        <p className={styles.sectionSub}>
          All responses use an explicit allowlist DTO. Internal database fields
          and raw Bradley-Terry latent strengths are excluded from every payload.
        </p>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Field</th>
                <th>Type</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              {SCHEMA_FIELDS.map((item) => (
                <tr key={item.field}>
                  <td>
                    <span className={styles.paramName}>{item.field}</span>
                  </td>
                  <td>
                    <span className={styles.typeTag}>{item.type}</span>
                  </td>
                  <td>{item.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Attribution & Methodology */}
      <section className={styles.callout} aria-labelledby="attribution-heading">
        <div className={styles.calloutBody}>
          <h2 id="attribution-heading" className={styles.calloutTitle}>
            Attribution &amp; Methodology
          </h2>
          <p className={styles.calloutText}>
            No API key or account is required. When publishing charts, tables,
            or analyses built on TierBoard data, please attribute{' '}
            <strong>TierBoard (tierboard.xyz)</strong> and respect the{' '}
            <code className={styles.inlineCode}>ETag</code> /{' '}
            <code className={styles.inlineCode}>If-None-Match</code> caching
            headers — rankings recompute hourly.
          </p>
        </div>
        <div className={styles.calloutLinks}>
          <Link href="/methodology" className={styles.actionLink}>
            How rankings work →
          </Link>
          <Link href="/board" className={styles.actionLink}>
            View live board →
          </Link>
        </div>
      </section>
    </div>
  );
}
