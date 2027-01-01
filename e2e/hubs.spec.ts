import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { MOCK_COMPANIES, mockTierboardApi } from './fixtures/mockApi';

interface MockHubOffice {
  company_id: string;
  city: string;
  region: string | null;
  macro_region: 'North America' | 'Europe' | 'Asia-Pacific' | 'Other' | null;
  country: string;
  lat: number;
  lng: number;
  is_hq: boolean;
}

const WORK_POLICIES: Record<string, 'In-Office' | 'Hybrid' | 'Remote'> = {
  openai: 'Hybrid',
  anthropic: 'Hybrid',
  'jane-street': 'In-Office',
  citadel: 'In-Office',
  stripe: 'Hybrid',
  nvidia: 'Hybrid',
  deepmind: 'Hybrid',
  'hudson-river': 'In-Office',
  meta: 'Hybrid',
  google: 'Hybrid',
  anduril: 'In-Office',
  vercel: 'Remote',
  figma: 'Hybrid',
  linear: 'Remote',
};

const MOCK_HUB_OFFICES: MockHubOffice[] = [
  // San Francisco — 6 companies, 4 HQs
  { company_id: 'openai', city: 'San Francisco', region: 'bay-area', macro_region: 'North America', country: 'United States', lat: 37.77, lng: -122.41, is_hq: true },
  { company_id: 'anthropic', city: 'San Francisco', region: 'bay-area', macro_region: 'North America', country: 'United States', lat: 37.77, lng: -122.41, is_hq: true },
  { company_id: 'stripe', city: 'San Francisco', region: 'bay-area', macro_region: 'North America', country: 'United States', lat: 37.77, lng: -122.41, is_hq: true },
  { company_id: 'vercel', city: 'San Francisco', region: 'bay-area', macro_region: 'North America', country: 'United States', lat: 37.77, lng: -122.41, is_hq: true },
  { company_id: 'figma', city: 'San Francisco', region: 'bay-area', macro_region: 'North America', country: 'United States', lat: 37.77, lng: -122.41, is_hq: false },
  { company_id: 'linear', city: 'San Francisco', region: 'bay-area', macro_region: 'North America', country: 'United States', lat: 37.77, lng: -122.41, is_hq: false },

  // New York — 5 companies, 2 HQs
  { company_id: 'jane-street', city: 'New York', region: 'nyc', macro_region: 'North America', country: 'United States', lat: 40.71, lng: -74.0, is_hq: true },
  { company_id: 'hudson-river', city: 'New York', region: 'nyc', macro_region: 'North America', country: 'United States', lat: 40.71, lng: -74.0, is_hq: true },
  { company_id: 'openai', city: 'New York', region: 'nyc', macro_region: 'North America', country: 'United States', lat: 40.71, lng: -74.0, is_hq: false },
  { company_id: 'anthropic', city: 'New York', region: 'nyc', macro_region: 'North America', country: 'United States', lat: 40.71, lng: -74.0, is_hq: false },
  { company_id: 'google', city: 'New York', region: 'nyc', macro_region: 'North America', country: 'United States', lat: 40.71, lng: -74.0, is_hq: false },

  // London — 4 companies, 1 HQ (Europe)
  { company_id: 'deepmind', city: 'London', region: 'london', macro_region: 'Europe', country: 'United Kingdom', lat: 51.5, lng: -0.12, is_hq: true },
  { company_id: 'openai', city: 'London', region: 'london', macro_region: 'Europe', country: 'United Kingdom', lat: 51.5, lng: -0.12, is_hq: false },
  { company_id: 'anthropic', city: 'London', region: 'london', macro_region: 'Europe', country: 'United Kingdom', lat: 51.5, lng: -0.12, is_hq: false },
  { company_id: 'jane-street', city: 'London', region: 'london', macro_region: 'Europe', country: 'United Kingdom', lat: 51.5, lng: -0.12, is_hq: false },

  // Dublin — 3 companies, 0 HQs (Europe)
  { company_id: 'openai', city: 'Dublin', region: 'dublin', macro_region: 'Europe', country: 'Ireland', lat: 53.34, lng: -6.26, is_hq: false },
  { company_id: 'stripe', city: 'Dublin', region: 'dublin', macro_region: 'Europe', country: 'Ireland', lat: 53.34, lng: -6.26, is_hq: false },
  { company_id: 'meta', city: 'Dublin', region: 'dublin', macro_region: 'Europe', country: 'Ireland', lat: 53.34, lng: -6.26, is_hq: false },

  // Tokyo — 3 companies, 0 HQs (Asia-Pacific)
  { company_id: 'openai', city: 'Tokyo', region: 'tokyo', macro_region: 'Asia-Pacific', country: 'Japan', lat: 35.67, lng: 139.65, is_hq: false },
  { company_id: 'nvidia', city: 'Tokyo', region: 'tokyo', macro_region: 'Asia-Pacific', country: 'Japan', lat: 35.67, lng: 139.65, is_hq: false },
  { company_id: 'google', city: 'Tokyo', region: 'tokyo', macro_region: 'Asia-Pacific', country: 'Japan', lat: 35.67, lng: 139.65, is_hq: false },

  // Singapore — 3 companies, 0 HQs (Asia-Pacific)
  { company_id: 'stripe', city: 'Singapore', region: 'singapore', macro_region: 'Asia-Pacific', country: 'Singapore', lat: 1.35, lng: 103.81, is_hq: false },
  { company_id: 'citadel', city: 'Singapore', region: 'singapore', macro_region: 'Asia-Pacific', country: 'Singapore', lat: 1.35, lng: 103.81, is_hq: false },
  { company_id: 'jane-street', city: 'Singapore', region: 'singapore', macro_region: 'Asia-Pacific', country: 'Singapore', lat: 1.35, lng: 103.81, is_hq: false },

  // Miami — 1 company, 1 HQ (North America, high avg Aura)
  { company_id: 'citadel', city: 'Miami', region: 'miami', macro_region: 'North America', country: 'United States', lat: 25.76, lng: -80.19, is_hq: true },

  // Sao Paulo — 2 companies, 0 HQs (null macro_region -> Other)
  { company_id: 'google', city: 'Sao Paulo', region: 'latam', macro_region: null, country: 'Brazil', lat: -23.55, lng: -46.63, is_hq: false },
  { company_id: 'meta', city: 'Sao Paulo', region: 'latam', macro_region: null, country: 'Brazil', lat: -23.55, lng: -46.63, is_hq: false },
];

async function setupHubsMocks(page: Page, offices: MockHubOffice[] = MOCK_HUB_OFFICES) {
  await mockTierboardApi(page);

  // Enrich mock companies locally with work_policy so the hubs detail panel
  // exercises Stage + Work Policy tags without touching e2e/fixtures/mockApi.ts.
  const enrichedCompanies = MOCK_COMPANIES.map(c => ({
    ...c,
    work_policy: WORK_POLICIES[c.id] ?? null,
  }));

  await page.route('**/rest/v1/companies*', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(enrichedCompanies),
    });
  });

  const pageRequests: { from: number; to: number }[] = [];
  await page.route('**/rest/v1/company_offices*', async route => {
    const url = new URL(route.request().url());
    const offsetParam = url.searchParams.get('offset');
    const limitParam = url.searchParams.get('limit');
    const range = route.request().headers()['range'] ?? '';

    let from = 0;
    let to = offices.length - 1;

    const rangeMatch = range.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      from = Number(rangeMatch[1]);
      to = Number(rangeMatch[2]);
    } else if (offsetParam != null && limitParam != null) {
      from = Number(offsetParam);
      to = from + Number(limitParam) - 1;
    }

    pageRequests.push({ from, to });
    const slice = offices.slice(from, to + 1);

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(slice),
    });
  });

  return { pageRequests };
}

test.describe('Global Tech Hubs Explorer (/hubs)', () => {
  test('renders hub grid, filters by region/query/HQ, sorts, and opens detail panel', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setupHubsMocks(page);

    await page.goto('/hubs');

    await expect(page.getByRole('heading', { name: 'Global Tech Hubs', level: 1 })).toBeVisible();
    await expect(page.getByText(/8 cities/)).toBeVisible();
    await expect(page.getByText(/27 offices/)).toBeVisible();
    await expect(page.getByText(/4 regions/)).toBeVisible();

    const cards = page.getByTestId('hub-card');
    await expect(cards).toHaveCount(8);
    // Default sort is Most companies -> San Francisco (6) first
    await expect(cards.first()).toContainText('San Francisco');

    if (process.env.CAPTURE_HUBS_SCREENSHOTS === '1') {
      const dir = path.resolve(process.cwd(), 'tmp-pr-hubs-screenshots');
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, 'pr3-hubs-grid.png'), fullPage: false });
    }

    // Click San Francisco to open sticky detail panel
    await cards.first().click();
    const detailPanel = page.getByTestId('hub-detail-panel');
    await expect(detailPanel).toBeVisible();
    await expect(detailPanel.getByRole('heading', { name: 'San Francisco', level: 2 })).toBeVisible();

    const companyRows = detailPanel.getByTestId('hub-company-row');
    await expect(companyRows).toHaveCount(6);
    // Sorted by Aura: OpenAI (1920) first, Linear (1610) last
    await expect(companyRows.first()).toContainText('OpenAI');
    await expect(companyRows.first()).toContainText('HQ');
    await expect(companyRows.first()).toContainText('Late');
    await expect(companyRows.first()).toContainText('Hybrid');
    await expect(companyRows.first()).toHaveAttribute('href', '/company/openai');
    await expect(companyRows.last()).toContainText('Linear');

    if (process.env.CAPTURE_HUBS_SCREENSHOTS === '1') {
      const dir = path.resolve(process.cwd(), 'tmp-pr-hubs-screenshots');
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, 'pr3-hubs-selected.png'), fullPage: false });
    }

    // Close detail panel
    await detailPanel.getByRole('button', { name: 'Close hub details' }).click();
    await expect(detailPanel).toBeHidden();

    // Filter by Europe macro-region
    await page.getByRole('button', { name: 'Europe', exact: true }).click();
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText('London');
    await expect(cards.nth(1)).toContainText('Dublin');

    // Toggle HQ only -> only London has an HQ in Europe
    await page.getByRole('button', { name: 'HQ only' }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('London');

    // Reset back to All + turn off HQ only
    await page.getByRole('button', { name: 'HQ only' }).click();
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(cards).toHaveCount(8);

    // Search by country
    const searchInput = page.getByLabel('Search cities or countries');
    await searchInput.fill('Japan');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Tokyo');
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(cards).toHaveCount(8);

    // Sort by Highest avg Aura -> Miami (Citadel 1855) or London (1873.75) vs New York
    await page.getByLabel('Sort hubs').selectOption('avgAura');
    // London avg = (1780 + 1920 + 1905 + 1890)/4 = 1873.75 -> #1
    await expect(cards.first()).toContainText('London');
  });

  test('paginates company_offices beyond 1,000 rows so Europe and APAC hubs are never truncated', async ({ page }) => {
    const paddedOffices: MockHubOffice[] = [];
    // Generate 1,000 North America rows (many duplicates of San Francisco so aggregation stays compact)
    for (let i = 0; i < 1000; i++) {
      paddedOffices.push({
        company_id: MOCK_COMPANIES[i % MOCK_COMPANIES.length].id,
        city: 'San Francisco',
        region: 'bay-area',
        macro_region: 'North America',
        country: 'United States',
        lat: 37.77,
        lng: -122.41,
        is_hq: i === 0,
      });
    }
    // Page 2 rows (index 1000+)
    paddedOffices.push(
      { company_id: 'deepmind', city: 'London', region: 'london', macro_region: 'Europe', country: 'United Kingdom', lat: 51.5, lng: -0.12, is_hq: true },
      { company_id: 'nvidia', city: 'Tokyo', region: 'tokyo', macro_region: 'Asia-Pacific', country: 'Japan', lat: 35.67, lng: 139.65, is_hq: false },
    );

    const { pageRequests } = await setupHubsMocks(page, paddedOffices);
    await page.goto('/hubs');

    const cards = page.getByTestId('hub-card');
    await expect(cards).toHaveCount(3);
    await expect(page.getByTestId('hubs-grid')).toContainText('London');
    await expect(page.getByTestId('hubs-grid')).toContainText('Tokyo');
    expect(pageRequests).toEqual([
      { from: 0, to: 999 },
      { from: 1000, to: 1999 },
    ]);
  });

  test('renders cleanly on 390x844 mobile with zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupHubsMocks(page);

    await page.goto('/hubs');
    await expect(page.getByRole('heading', { name: 'Global Tech Hubs', level: 1 })).toBeVisible();
    await expect(page.getByTestId('hub-card')).toHaveCount(8);

    const overflowBefore = await page.evaluate(() => {
      return document.documentElement.scrollWidth - window.innerWidth;
    });
    expect(overflowBefore).toBeLessThanOrEqual(0);

    if (process.env.CAPTURE_HUBS_SCREENSHOTS === '1') {
      const dir = path.resolve(process.cwd(), 'tmp-pr-hubs-screenshots');
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, 'pr3-hubs-mobile.png'), fullPage: false });
    }

    // Tap a hub card on mobile and verify stacked detail panel also has zero horizontal overflow
    await page.getByTestId('hub-card').first().click();
    await expect(page.getByTestId('hub-detail-panel')).toBeVisible();
    const overflowAfter = await page.evaluate(() => {
      return document.documentElement.scrollWidth - window.innerWidth;
    });
    expect(overflowAfter).toBeLessThanOrEqual(0);
  });
});
