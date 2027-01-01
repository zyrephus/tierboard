import { test, expect } from '@playwright/test';

const MOCK_RANKINGS_TOP5 = {
  meta: {
    version: 'v1',
    model: 'bradley-terry',
    indexScale: 120,
    recencyHalfLifeDays: 30,
    total: 150,
    returned: 3,
    limit: 5,
    offset: 0,
    rankedCount: 150,
    updatedAt: '2026-12-31T16:00:00.000Z',
  },
  data: [
    {
      id: 'openai',
      name: 'OpenAI',
      tagline: 'Frontier AI research and deployment lab.',
      rank: 1,
      tier: 'S',
      aura: 1920,
      indexSe: 6.2,
      delta24h: 14,
      votes: 4820,
      wins: 3120,
      losses: 1700,
      games: 2410,
      ranked: true,
      sectors: ['ai'],
      stage: 'Late',
      hqCity: 'San Francisco',
      foundedYear: 2015,
      employeeBand: '1k–10k',
      valuation: '$300B',
      workPolicy: 'Hybrid',
      coreFocus: ['Frontier LLMs'],
      description: null,
      fundingSummary: null,
      logoUrl: null,
      websiteUrl: 'https://openai.com',
      url: 'https://tierboard.xyz/company/openai',
    },
    {
      id: 'anthropic',
      name: 'Anthropic',
      tagline: 'AI safety and research company building Claude.',
      rank: 2,
      tier: 'S',
      aura: 1905,
      indexSe: 6.5,
      delta24h: 19,
      votes: 4510,
      wins: 2890,
      losses: 1620,
      games: 2255,
      ranked: true,
      sectors: ['ai'],
      stage: 'Late',
      hqCity: 'San Francisco',
      foundedYear: 2021,
      employeeBand: '1k–10k',
      valuation: '$61.5B',
      workPolicy: 'Hybrid',
      coreFocus: ['AI Safety'],
      description: null,
      fundingSummary: null,
      logoUrl: null,
      websiteUrl: 'https://anthropic.com',
      url: 'https://tierboard.xyz/company/anthropic',
    },
    {
      id: 'jane-street',
      name: 'Jane Street',
      tagline: 'Quantitative trading firm built on OCaml.',
      rank: 3,
      tier: 'S',
      aura: 1890,
      indexSe: 5.9,
      delta24h: 6,
      votes: 5120,
      wins: 3340,
      losses: 1780,
      games: 2560,
      ranked: true,
      sectors: ['quant'],
      stage: 'Private',
      hqCity: 'New York',
      foundedYear: 2000,
      employeeBand: '1k–10k',
      valuation: 'Private',
      workPolicy: 'In-Office',
      coreFocus: ['Market Making'],
      description: null,
      fundingSummary: null,
      logoUrl: null,
      websiteUrl: 'https://janestreet.com',
      url: 'https://tierboard.xyz/company/jane-street',
    },
  ],
};

const MOCK_COMPANY_OPENAI = {
  meta: {
    version: 'v1',
    model: 'bradley-terry',
    indexScale: 120,
    recencyHalfLifeDays: 30,
    updatedAt: '2026-12-31T16:00:00.000Z',
  },
  data: {
    ...MOCK_RANKINGS_TOP5.data[0],
    sectorStandings: [{ sectorId: 'ai', rank: 1, total: 18 }],
    expectedWinVsField: 0.8742,
    closestPeers: [
      { id: 'anthropic', name: 'Anthropic', rank: 2, tier: 'S', aura: 1905, winProbability: 0.5715 },
      { id: 'jane-street', name: 'Jane Street', rank: 3, tier: 'S', aura: 1890, winProbability: 0.6401 },
    ],
    offices: [
      { city: 'San Francisco', region: 'sf', macroRegion: 'North America', country: 'US', isHq: true },
      { city: 'London', region: 'london', macroRegion: 'Europe', country: 'UK', isHq: false },
    ],
  },
};

test.describe('Public JSON API v1 routes', () => {
  test('OPTIONS preflight returns 204 with CORS and version headers', async ({ request }) => {
    for (const url of ['/api/v1/rankings', '/api/v1/companies/openai']) {
      const res = await request.fetch(url, { method: 'OPTIONS' });
      expect(res.status()).toBe(204);
      expect(res.headers()['access-control-allow-origin']).toBe('*');
      expect(res.headers()['access-control-allow-methods']).toContain('GET');
      expect(res.headers()['access-control-allow-methods']).toContain('OPTIONS');
      expect(res.headers()['x-tierboard-api-version']).toBe('1');
    }
  });

  test('GET /api/v1/rankings validates query parameters with structured 400 errors', async ({ request }) => {
    const badTier = await request.get('/api/v1/rankings?tier=Z');
    expect(badTier.status()).toBe(400);
    expect(badTier.headers()['access-control-allow-origin']).toBe('*');
    expect(badTier.headers()['x-tierboard-api-version']).toBe('1');
    const body = await badTier.json();
    expect(body).toMatchObject({
      error: {
        code: 'invalid_parameter',
        parameter: 'tier',
      },
    });

    const badSort = await request.get('/api/v1/rankings?sort=strength');
    expect(badSort.status()).toBe(400);
    const sortBody = await badSort.json();
    expect(sortBody.error.parameter).toBe('sort');
  });

  test('GET /api/v1/companies/:id validates slug format and handles missing DB gracefully', async ({ request }) => {
    const badId = await request.get('/api/v1/companies/INVALID!ID');
    expect(badId.status()).toBe(400);
    expect(badId.headers()['x-tierboard-api-version']).toBe('1');
    const badBody = await badId.json();
    expect(badBody).toMatchObject({
      error: {
        code: 'invalid_parameter',
        parameter: 'id',
      },
    });

    const res = await request.get('/api/v1/companies/openai');
    expect([200, 404, 503]).toContain(res.status());
    expect(res.headers()['access-control-allow-origin']).toBe('*');
    expect(res.headers()['x-tierboard-api-version']).toBe('1');
    if (res.status() === 503) {
      const errBody = await res.json();
      expect(errBody.error.code).toBe('service_unavailable');
    }
  });

  test('GET /api/v1/rankings handles mock/offline mode with structured 503 or live 200 with ETag', async ({ request }) => {
    const res = await request.get('/api/v1/rankings?limit=5');
    expect([200, 503]).toContain(res.status());
    expect(res.headers()['access-control-allow-origin']).toBe('*');
    expect(res.headers()['x-tierboard-api-version']).toBe('1');
    if (res.status() === 200) {
      const etag = res.headers()['etag'];
      expect(etag).toMatch(/^W\/"[0-9a-f]{16}"$/);
      const notMod = await request.get('/api/v1/rankings?limit=5', {
        headers: { 'If-None-Match': etag },
      });
      expect(notMod.status()).toBe(304);
    } else {
      const body = await res.json();
      expect(body.error.code).toBe('service_unavailable');
    }
  });
});

test.describe('/developers interactive docs page', () => {
  test('renders docs, switches code tabs, copies snippet, and runs Live Response Explorer', async ({ page }) => {
    await page.route('**/api/v1/**', async (route) => {
      const url = route.request().url();
      const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'X-TierBoard-API-Version': '1',
        ETag: 'W/"a1b2c3d4e5f60708"',
      };
      if (url.includes('/api/v1/companies/openai')) {
        await route.fulfill({ status: 200, headers, body: JSON.stringify(MOCK_COMPANY_OPENAI) });
        return;
      }
      if (url.includes('sector=ai')) {
        await route.fulfill({
          status: 200,
          headers,
          body: JSON.stringify({
            ...MOCK_RANKINGS_TOP5,
            meta: { ...MOCK_RANKINGS_TOP5.meta, total: 2, returned: 2 },
            data: MOCK_RANKINGS_TOP5.data.filter((c) => c.sectors.includes('ai')),
          }),
        });
        return;
      }
      await route.fulfill({ status: 200, headers, body: JSON.stringify(MOCK_RANKINGS_TOP5) });
    });

    await page.goto('/developers');

    await expect(page.getByRole('heading', { name: 'TierBoard JSON API' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'How rankings work →' })).toHaveAttribute('href', '/methodology');

    // Run default preset in Live Response Explorer
    await page.getByRole('button', { name: 'Run request' }).click();
    await expect(page.getByTestId('explorer-status')).toContainText('200');
    await expect(page.getByTestId('explorer-latency')).toContainText('ms');
    await expect(page.getByTestId('explorer-response')).toContainText('"bradley-terry"');
    await expect(page.getByTestId('explorer-response')).toContainText('"OpenAI"');

    // Switch preset to /api/v1/companies/openai
    await page.getByRole('button', { name: '/api/v1/companies/openai' }).click();
    await expect(page.getByTestId('explorer-response')).toContainText('"expectedWinVsField"');
    await expect(page.getByTestId('explorer-response')).toContainText('"closestPeers"');

    // Code tabs + copy button
    await page.getByRole('tab', { name: 'JavaScript' }).click();
    await expect(page.getByTestId('code-snippet')).toContainText('await fetch(');
    await page.getByRole('tab', { name: 'Python' }).click();
    await expect(page.getByTestId('code-snippet')).toContainText('requests.get(');

    const copyBtn = page.getByRole('button', { name: 'Copy' });
    await copyBtn.click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  });

  test('renders cleanly on 390x844 mobile with zero horizontal page overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/developers');
    await expect(page.getByRole('heading', { name: 'TierBoard JSON API' })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
