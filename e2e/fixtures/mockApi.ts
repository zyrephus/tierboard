import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { SECTORS } from '../../lib/data';
import type { CompanyStage, EmployeeBand, MacroRegion, WorkPolicy } from '../../lib/types';

export function isLiveReadsMode(): boolean {
  if (process.env.PLAYWRIGHT_MOCK_API === '1') return false;
  return (
    fs.existsSync(path.resolve(process.cwd(), '.env.local')) ||
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL)
  );
}

export interface MockCompanyRow {
  id: string;
  name: string;
  tagline: string;
  logo_url: string | null;
  website_url: string | null;
  elo: number;
  starting_elo: number;
  votes: number;
  wins: number;
  losses: number;
  delta_24h: number;
  games: number;
  index_se: number;
  stage: CompanyStage | null;
  hq_city: string | null;
  founded_year: number | null;
  employee_band: EmployeeBand | null;
  valuation: string | null;
  work_policy?: WorkPolicy | null;
  core_focus?: string[] | null;
  description?: string | null;
  funding_summary?: string | null;
  company_sectors: { sector_id: string }[];
}

export const MOCK_COMPANIES: MockCompanyRow[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    tagline: 'Frontier AI research and deployment lab building reasoning models and safe general alignment.',
    description: 'OpenAI develops frontier reasoning and multimodal models powering ChatGPT, developer APIs, and enterprise AI infrastructure worldwide.',
    funding_summary: '$57.9B raised · Latest $40B round at $300B valuation',
    logo_url: null,
    website_url: 'https://openai.com',
    elo: 1920,
    starting_elo: 1840,
    votes: 4820,
    wins: 3120,
    losses: 1700,
    delta_24h: 14,
    games: 2410,
    index_se: 6.2,
    stage: 'Late',
    hq_city: 'San Francisco',
    founded_year: 2015,
    employee_band: '1k–10k',
    valuation: '$300B',
    work_policy: 'In-Office',
    core_focus: ['Frontier LLMs', 'Reasoning Systems', 'Multimodal AI', 'AI Safety'],
    company_sectors: [{ sector_id: 'ai' }],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    tagline: 'AI safety and research company building reliable, steerable Claude models.',
    description: 'Anthropic is an AI safety and research lab building frontier Claude models with a focus on interpretability and enterprise reliability.',
    funding_summary: '$18.2B raised · Backed by Amazon and Google',
    logo_url: null,
    website_url: 'https://anthropic.com',
    elo: 1905,
    starting_elo: 1810,
    votes: 4510,
    wins: 2890,
    losses: 1620,
    delta_24h: 19,
    games: 2255,
    index_se: 6.5,
    stage: 'Late',
    hq_city: 'San Francisco',
    founded_year: 2021,
    employee_band: '1k–10k',
    valuation: '$61.5B',
    work_policy: 'Hybrid',
    core_focus: ['AI Safety', 'Interpretability', 'Coding Agents'],
    company_sectors: [{ sector_id: 'ai' }],
  },
  {
    id: 'jane-street',
    name: 'Jane Street',
    tagline: 'Quantitative trading firm and global liquidity provider built on OCaml.',
    description: 'Jane Street is a quantitative trading firm and global market maker operating across equities, ETFs, options, and fixed income.',
    logo_url: null,
    website_url: 'https://janestreet.com',
    elo: 1890,
    starting_elo: 1875,
    votes: 5120,
    wins: 3340,
    losses: 1780,
    delta_24h: 6,
    games: 2560,
    index_se: 5.9,
    stage: 'Private',
    hq_city: 'New York',
    founded_year: 2000,
    employee_band: '1k–10k',
    valuation: 'Private',
    work_policy: 'In-Office',
    core_focus: ['Market Making', 'Quantitative Research', 'OCaml Systems'],
    company_sectors: [{ sector_id: 'quant' }],
  },
  {
    id: 'citadel',
    name: 'Citadel',
    tagline: 'Multi-strategy alternative investment manager and market maker.',
    logo_url: null,
    website_url: 'https://citadel.com',
    elo: 1855,
    starting_elo: 1860,
    votes: 4100,
    wins: 2480,
    losses: 1620,
    delta_24h: -4,
    games: 2050,
    index_se: 6.8,
    stage: 'Private',
    hq_city: 'Miami',
    founded_year: 1990,
    employee_band: '1k–10k',
    valuation: '$65B AUM',
    work_policy: 'In-Office',
    core_focus: ['Multi-Strategy', 'Systematic Trading', 'Risk Engineering'],
    company_sectors: [{ sector_id: 'quant' }],
  },
  {
    id: 'stripe',
    name: 'Stripe',
    tagline: 'Programmable financial infrastructure and payments APIs for the internet.',
    description: 'Stripe builds global payments, billing, and treasury infrastructure powering internet commerce from startups to Fortune 500 enterprises.',
    logo_url: null,
    website_url: 'https://stripe.com',
    elo: 1810,
    starting_elo: 1790,
    votes: 3980,
    wins: 2290,
    losses: 1690,
    delta_24h: 8,
    games: 1990,
    index_se: 7.0,
    stage: 'Late',
    hq_city: 'South San Francisco, CA',
    founded_year: 2010,
    employee_band: '1k–10k',
    valuation: '$91.5B',
    work_policy: 'Hybrid',
    core_focus: ['Payments APIs', 'Billing Infrastructure', 'Developer Platform'],
    company_sectors: [{ sector_id: 'fintech' }, { sector_id: 'unicorn' }],
  },
  {
    id: 'nvidia',
    name: 'NVIDIA',
    tagline: 'Accelerated computing, GPUs, and CUDA powering modern AI infrastructure.',
    logo_url: null,
    website_url: 'https://nvidia.com',
    elo: 1795,
    starting_elo: 1740,
    votes: 4450,
    wins: 2510,
    losses: 1940,
    delta_24h: 11,
    games: 2225,
    index_se: 6.7,
    stage: 'Public',
    hq_city: 'Santa Clara',
    founded_year: 1993,
    employee_band: '10k+',
    valuation: '$3.2T',
    work_policy: 'Hybrid',
    core_focus: ['AI Accelerators', 'CUDA', 'Data Center Networking'],
    company_sectors: [{ sector_id: 'hardware' }, { sector_id: 'ai' }],
  },
  {
    id: 'deepmind',
    name: 'Google DeepMind',
    tagline: 'AI research laboratory behind AlphaFold, Gemini, and reinforcement learning.',
    logo_url: null,
    website_url: 'https://deepmind.google',
    elo: 1780,
    starting_elo: 1775,
    votes: 3650,
    wins: 2040,
    losses: 1610,
    delta_24h: 3,
    games: 1825,
    index_se: 7.4,
    stage: 'Subsidiary',
    hq_city: 'Cambridge, United Kingdom',
    founded_year: 2010,
    employee_band: '1k–10k',
    valuation: 'Alphabet',
    work_policy: 'Hybrid',
    core_focus: ['Foundation Models', 'Scientific AI', 'Reinforcement Learning'],
    company_sectors: [{ sector_id: 'ai' }, { sector_id: 'bigtech' }],
  },
  {
    id: 'hudson-river',
    name: 'Hudson River Trading',
    tagline: 'Algorithmic trading firm combining scientific research and low-latency systems.',
    logo_url: null,
    website_url: 'https://hudsonrivertrading.com',
    elo: 1755,
    starting_elo: 1760,
    votes: 3210,
    wins: 1720,
    losses: 1490,
    delta_24h: -2,
    games: 1605,
    index_se: 7.8,
    stage: 'Private',
    hq_city: 'New York',
    founded_year: 2002,
    employee_band: '250–1k',
    valuation: 'Private',
    company_sectors: [{ sector_id: 'quant' }],
  },
  {
    id: 'meta',
    name: 'Meta',
    tagline: 'Social platforms, open-weights AI research, and global-scale infrastructure.',
    logo_url: null,
    website_url: 'https://meta.com',
    elo: 1720,
    starting_elo: 1745,
    votes: 4320,
    wins: 2180,
    losses: 2140,
    delta_24h: -7,
    games: 2160,
    index_se: 6.9,
    stage: 'Public',
    hq_city: 'Menlo Park',
    founded_year: 2004,
    employee_band: '10k+',
    valuation: '$1.6T',
    company_sectors: [{ sector_id: 'bigtech' }],
  },
  {
    id: 'google',
    name: 'Google',
    tagline: 'Search, cloud, Android, and foundational distributed systems at global scale.',
    logo_url: null,
    website_url: 'https://google.com',
    elo: 1705,
    starting_elo: 1720,
    votes: 4610,
    wins: 2290,
    losses: 2320,
    delta_24h: -3,
    games: 2305,
    index_se: 6.6,
    stage: 'Public',
    hq_city: 'Mountain View',
    founded_year: 1998,
    employee_band: '10k+',
    valuation: '$2.1T',
    company_sectors: [{ sector_id: 'bigtech' }],
  },
  {
    id: 'anduril',
    name: 'Anduril',
    tagline: 'Autonomous defense systems, Lattice OS, and next-generation aerospace.',
    logo_url: null,
    website_url: 'https://anduril.com',
    elo: 1680,
    starting_elo: 1640,
    votes: 2890,
    wins: 1410,
    losses: 1480,
    delta_24h: 12,
    games: 1445,
    index_se: 8.1,
    stage: 'Late',
    hq_city: 'Costa Mesa',
    founded_year: 2017,
    employee_band: '1k–10k',
    valuation: '$28B',
    company_sectors: [{ sector_id: 'defense' }, { sector_id: 'unicorn' }],
  },
  {
    id: 'vercel',
    name: 'Vercel',
    tagline: 'Frontend cloud platform and creators of Next.js.',
    logo_url: null,
    website_url: 'https://vercel.com',
    elo: 1650,
    starting_elo: 1630,
    votes: 2440,
    wins: 1120,
    losses: 1320,
    delta_24h: 5,
    games: 1220,
    index_se: 8.5,
    stage: 'Growth',
    hq_city: 'San Francisco',
    founded_year: 2015,
    employee_band: '250–1k',
    valuation: '$3.25B',
    company_sectors: [{ sector_id: 'devtools' }, { sector_id: 'startup' }],
  },
  {
    id: 'figma',
    name: 'Figma',
    tagline: 'Collaborative browser-based interface design and prototyping platform.',
    logo_url: null,
    website_url: 'https://figma.com',
    elo: 1630,
    starting_elo: 1620,
    votes: 2780,
    wins: 1260,
    losses: 1520,
    delta_24h: 2,
    games: 1390,
    index_se: 8.3,
    stage: 'Late',
    hq_city: 'San Francisco',
    founded_year: 2012,
    employee_band: '1k–10k',
    valuation: '$12.5B',
    company_sectors: [{ sector_id: 'devtools' }, { sector_id: 'unicorn' }],
  },
  {
    id: 'linear',
    name: 'Linear',
    tagline: 'High-craft issue tracking and product planning for software teams.',
    logo_url: null,
    website_url: 'https://linear.app',
    elo: 1610,
    starting_elo: 1585,
    votes: 2150,
    wins: 980,
    losses: 1170,
    delta_24h: 9,
    games: 1075,
    index_se: 8.9,
    stage: 'Early',
    hq_city: 'San Francisco',
    founded_year: 2019,
    employee_band: '50–250',
    valuation: '$400M',
    company_sectors: [{ sector_id: 'devtools' }, { sector_id: 'startup' }],
  },
];

const MOCK_OFFICES: Record<
  string,
  { city: string; region: string | null; macro_region: MacroRegion; country: string; is_hq: boolean }[]
> = {
  openai: [
    { city: 'San Francisco', region: 'CA', macro_region: 'North America', country: 'US', is_hq: true },
    { city: 'New York', region: 'NY', macro_region: 'North America', country: 'US', is_hq: false },
    { city: 'Seattle', region: 'WA', macro_region: 'North America', country: 'US', is_hq: false },
    { city: 'London', region: null, macro_region: 'Europe', country: 'UK', is_hq: false },
    { city: 'Dublin', region: null, macro_region: 'Europe', country: 'IE', is_hq: false },
    { city: 'Tokyo', region: null, macro_region: 'Asia-Pacific', country: 'JP', is_hq: false },
    { city: 'Singapore', region: null, macro_region: 'Asia-Pacific', country: 'SG', is_hq: false },
  ],
  anthropic: [
    { city: 'San Francisco', region: 'CA', macro_region: 'North America', country: 'US', is_hq: true },
    { city: 'New York', region: 'NY', macro_region: 'North America', country: 'US', is_hq: false },
    { city: 'London', region: null, macro_region: 'Europe', country: 'UK', is_hq: false },
  ],
  stripe: [
    { city: 'South San Francisco', region: 'CA', macro_region: 'North America', country: 'US', is_hq: true },
    { city: 'Seattle', region: 'WA', macro_region: 'North America', country: 'US', is_hq: false },
    { city: 'Dublin', region: null, macro_region: 'Europe', country: 'IE', is_hq: false },
    { city: 'Singapore', region: null, macro_region: 'Asia-Pacific', country: 'SG', is_hq: false },
  ],
};

const RANGE_HOURS: Record<string, number> = {
  '1D': 24,
  '1W': 24 * 7,
  '3M': 24 * 90,
  '1Y': 24 * 120,
  ALL: 24 * 120,
};

function buildSeries(companyIds: string[], range: string) {
  const now = Date.now();
  const totalHours = RANGE_HOURS[range] ?? 24;
  const steps = 18;
  const rows: { company_id: string; t: string; elo: number }[] = [];

  for (const id of companyIds) {
    const company = MOCK_COMPANIES.find(c => c.id === id);
    if (!company) continue;
    const base = company.starting_elo;
    const end = company.elo;
    const seed = id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const ts = now - (1 - frac) * totalHours * 3_600_000;
      const wave = Math.sin(frac * Math.PI * 2 + seed) * 12;
      const elo = Math.round((base + (end - base) * frac + (i === steps ? 0 : wave)) * 10) / 10;
      rows.push({
        company_id: id,
        t: new Date(ts).toISOString(),
        elo,
      });
    }
  }
  return rows;
}

export interface RecordedVote {
  winnerId: string;
  loserId: string;
  cohort: string;
  sessionId: string;
  source: string | null;
}

export interface RecordedSuggestion {
  type: string;
  companyName: string;
  tagline?: string;
  sectors: string[];
  tagAction?: string;
}

export interface MockApiHandle {
  votes: RecordedVote[];
  suggestions: RecordedSuggestion[];
}

export async function mockTierboardApi(page: Page): Promise<MockApiHandle> {
  const votes: RecordedVote[] = [];
  const suggestions: RecordedSuggestion[] = [];
  const liveReads = isLiveReadsMode();

  // Only mock Supabase read endpoints when no local Supabase env is configured
  // (or PLAYWRIGHT_MOCK_API=1 is explicitly set). Write endpoints (/api/vote,
  // /api/suggest) are always intercepted so tests never mutate a live database.
  if (!liveReads) {
    await page.route('**/rest/v1/companies*', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_COMPANIES),
      });
    });

    await page.route('**/rest/v1/sectors*', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SECTORS),
      });
    });

    await page.route('**/rest/v1/company_offices*', async route => {
      const url = new URL(route.request().url());
      const eqParam = url.searchParams.get('company_id') ?? '';
      const companyId = eqParam.replace(/^eq\./, '');
      const offices = MOCK_OFFICES[companyId] ?? [
        { city: 'San Francisco', region: 'CA', macro_region: 'North America', country: 'US', is_hq: true },
      ];
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(offices),
      });
    });

    await page.route('**/rest/v1/elo_snapshots*', async route => {
      const earliest = new Date(Date.now() - 120 * 86_400_000).toISOString();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ t: earliest }]),
      });
    });

    await page.route('**/rest/v1/rpc/get_elo_series*', async route => {
      let body: { p_company_ids?: string[]; p_range?: string } = {};
      try {
        body = route.request().postDataJSON() ?? {};
      } catch {
        body = {};
      }
      const ids = Array.isArray(body.p_company_ids) ? body.p_company_ids : [];
      const range = typeof body.p_range === 'string' ? body.p_range : '1D';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(buildSeries(ids, range)),
      });
    });
  }

  // Always intercept Next.js write API routes so tests never pollute a live DB
  await page.route('**/api/vote', async route => {
    const payload = route.request().postDataJSON() as RecordedVote;
    votes.push(payload);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { ok: true } }),
    });
  });

  await page.route('**/api/suggest', async route => {
    const payload = route.request().postDataJSON() as RecordedSuggestion;
    suggestions.push(payload);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  return { votes, suggestions };
}
