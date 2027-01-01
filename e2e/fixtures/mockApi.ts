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
  employee_count: number | null;
  employee_band: EmployeeBand | null;
  valuation: string | null;
  work_policy: WorkPolicy | null;
  core_focus: string[] | null;
  description: string | null;
  funding_summary: string | null;
  company_sectors: { sector_id: string }[];
}

export interface MockOfficeRow {
  city: string;
  region: string | null;
  macro_region: MacroRegion | null;
  country: string;
  lat: number;
  lng: number;
  is_hq: boolean;
}

export const MOCK_COMPANIES: MockCompanyRow[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    tagline: 'Frontier AI research and deployment lab building reasoning models and safe general alignment.',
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
    employee_count: 3500,
    employee_band: '1k–10k',
    valuation: '$300B',
    work_policy: 'In-Office',
    core_focus: ['Frontier Models', 'ChatGPT', 'Reasoning', 'API Platform'],
    description: 'OpenAI develops frontier AI models, ChatGPT, and developer APIs aimed at building safe artificial general intelligence.',
    funding_summary: '$57.9B raised; backed by Microsoft, SoftBank, and Thrive Capital.',
    company_sectors: [{ sector_id: 'ai' }],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    tagline: 'AI safety and research company building reliable, steerable Claude models.',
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
    employee_count: 1800,
    employee_band: '1k–10k',
    valuation: '$61.5B',
    work_policy: 'Hybrid',
    core_focus: ['Claude Models', 'AI Safety', 'Constitutional AI', 'Developer Tools'],
    description: 'Anthropic is an AI safety and research company building the Claude family of frontier models and coding agents.',
    funding_summary: '$17.8B raised; backed by Amazon, Google, and Lightspeed.',
    company_sectors: [{ sector_id: 'ai' }],
  },
  {
    id: 'jane-street',
    name: 'Jane Street',
    tagline: 'Quantitative trading firm and global liquidity provider built on OCaml.',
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
    employee_count: 2600,
    employee_band: '1k–10k',
    valuation: 'Private',
    work_policy: 'In-Office',
    core_focus: ['Market Making', 'Quantitative Research', 'OCaml Systems', 'ETF Liquidity'],
    description: 'Jane Street is a global quantitative trading firm and liquidity provider known for functional programming and research-driven markets.',
    funding_summary: 'Privately held partnership; self-funded from trading operations.',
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
    employee_count: 4000,
    employee_band: '1k–10k',
    valuation: '$65B AUM',
    work_policy: 'In-Office',
    core_focus: ['Multi-Strategy Hedge Fund', 'Quantitative Trading', 'Fixed Income', 'Equities'],
    description: 'Citadel is a multinational hedge fund and financial services firm operating across equities, commodities, credit, and quantitative strategies.',
    funding_summary: 'Privately held investment firm managing over $65B in capital.',
    company_sectors: [{ sector_id: 'quant' }],
  },
  {
    id: 'stripe',
    name: 'Stripe',
    tagline: 'Programmable financial infrastructure and payments APIs for the internet.',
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
    employee_count: 8500,
    employee_band: '1k–10k',
    valuation: '$91.5B',
    work_policy: 'Hybrid',
    core_focus: ['Payments Infrastructure', 'Billing & Tax', 'Treasury', 'Developer APIs'],
    description: 'Stripe builds programmable payments, billing, and financial infrastructure powering online businesses from startups to global enterprises.',
    funding_summary: '$9.8B raised; backed by Sequoia Capital, Thrive Capital, and Founders Fund.',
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
    employee_count: 32000,
    employee_band: '10k+',
    valuation: '$3.2T',
    work_policy: 'Hybrid',
    core_focus: ['AI Accelerators', 'CUDA', 'Data Center Networking', 'Graphics'],
    description: 'NVIDIA designs GPUs, accelerated computing systems, and the CUDA software stack underpinning AI training and inference worldwide.',
    funding_summary: 'Publicly traded on NASDAQ (NVDA); IPO in 1999.',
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
    employee_count: 3000,
    employee_band: '1k–10k',
    valuation: 'Alphabet',
    work_policy: 'Hybrid',
    core_focus: ['Gemini Models', 'AlphaFold', 'Reinforcement Learning', 'AI for Science'],
    description: 'Google DeepMind is Alphabet’s flagship AI research laboratory developing Gemini models, AlphaFold, and foundational scientific AI systems.',
    funding_summary: 'Acquired by Google in 2014; operates as an Alphabet subsidiary.',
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
    employee_count: 900,
    employee_band: '250–1k',
    valuation: 'Private',
    work_policy: 'In-Office',
    core_focus: ['Algorithmic Trading', 'Low-Latency C++', 'Machine Learning', 'Market Microstructure'],
    description: 'Hudson River Trading is a multi-asset quantitative trading firm combining statistical modeling with ultra-low-latency engineering.',
    funding_summary: 'Privately held; self-funded from quantitative trading operations.',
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
    employee_count: 72000,
    employee_band: '10k+',
    valuation: '$1.6T',
    work_policy: 'Hybrid',
    core_focus: ['Social Platforms', 'Llama AI', 'Ads Ranking', 'AR/VR Hardware'],
    description: 'Meta builds global social and messaging products alongside open-weights Llama AI models and Reality Labs hardware.',
    funding_summary: 'Publicly traded on NASDAQ (META); IPO in 2012.',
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
    employee_count: 180000,
    employee_band: '10k+',
    valuation: '$2.1T',
    work_policy: 'Hybrid',
    core_focus: ['Search', 'Google Cloud', 'Android', 'Distributed Infrastructure'],
    description: 'Google operates global search, YouTube, Android, and Google Cloud atop planet-scale distributed infrastructure.',
    funding_summary: 'Publicly traded as Alphabet Inc. on NASDAQ (GOOGL); IPO in 2004.',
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
    employee_count: 4500,
    employee_band: '1k–10k',
    valuation: '$28B',
    work_policy: 'In-Office',
    core_focus: ['Autonomous Systems', 'Lattice OS', 'Aerospace', 'Defense Manufacturing'],
    description: 'Anduril Industries builds autonomous defense hardware and the Lattice AI command-and-control software platform.',
    funding_summary: '$3.8B raised; backed by Founders Fund, Andreessen Horowitz, and Sands Capital.',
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
    employee_count: 600,
    employee_band: '250–1k',
    valuation: '$3.25B',
    work_policy: 'Remote',
    core_focus: ['Next.js', 'Edge Cloud', 'AI SDK', 'v0'],
    description: 'Vercel provides the frontend cloud platform for deploying web applications and stewards Next.js and the AI SDK.',
    funding_summary: '$563M raised; backed by Accel, GV, and Bedrock.',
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
    employee_count: 1500,
    employee_band: '1k–10k',
    valuation: '$12.5B',
    work_policy: 'Hybrid',
    core_focus: ['Interface Design', 'Design Systems', 'Prototyping', 'Multiplayer Canvas'],
    description: 'Figma is a collaborative browser-based platform for UI design, design systems, whiteboarding, and developer handoff.',
    funding_summary: '$333M raised; backed by Index Ventures, Greylock, and Kleiner Perkins.',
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
    employee_count: 90,
    employee_band: '50–250',
    valuation: '$400M',
    work_policy: 'Remote',
    core_focus: ['Issue Tracking', 'Product Roadmaps', 'Sync Engine', 'Developer Workflow'],
    description: 'Linear builds fast, keyboard-first issue tracking and product planning software engineered for high-velocity teams.',
    funding_summary: '$52M raised; backed by Accel and Sequoia Capital.',
    company_sectors: [{ sector_id: 'devtools' }, { sector_id: 'startup' }],
  },
];

const MOCK_OFFICES: Record<string, MockOfficeRow[]> = {
  openai: [
    { city: 'San Francisco', region: 'CA', macro_region: 'North America', country: 'US', lat: 37.7749, lng: -122.4194, is_hq: true },
    { city: 'New York', region: 'NY', macro_region: 'North America', country: 'US', lat: 40.7128, lng: -74.006, is_hq: false },
    { city: 'London', region: null, macro_region: 'Europe', country: 'UK', lat: 51.5072, lng: -0.1276, is_hq: false },
    { city: 'Dublin', region: null, macro_region: 'Europe', country: 'IE', lat: 53.3498, lng: -6.2603, is_hq: false },
  ],
  anthropic: [
    { city: 'San Francisco', region: 'CA', macro_region: 'North America', country: 'US', lat: 37.7749, lng: -122.4194, is_hq: true },
    { city: 'New York', region: 'NY', macro_region: 'North America', country: 'US', lat: 40.7128, lng: -74.006, is_hq: false },
    { city: 'London', region: null, macro_region: 'Europe', country: 'UK', lat: 51.5072, lng: -0.1276, is_hq: false },
  ],
  stripe: [
    { city: 'South San Francisco', region: 'CA', macro_region: 'North America', country: 'US', lat: 37.6547, lng: -122.4077, is_hq: true },
    { city: 'Dublin', region: null, macro_region: 'Europe', country: 'IE', lat: 53.3498, lng: -6.2603, is_hq: false },
    { city: 'Seattle', region: 'WA', macro_region: 'North America', country: 'US', lat: 47.6062, lng: -122.3321, is_hq: false },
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
        {
          city: 'San Francisco',
          region: 'CA',
          macro_region: 'North America',
          country: 'US',
          lat: 37.7749,
          lng: -122.4194,
          is_hq: true,
        },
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
