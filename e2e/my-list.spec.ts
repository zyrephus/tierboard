import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

const SEEDED_HISTORY = [
  // 9 crowd-aligned picks
  { winner: 'openai', loser: 'google', delta: 0, ts: 1_735_000_001_000 },
  { winner: 'openai', loser: 'meta', delta: 0, ts: 1_735_000_002_000 },
  { winner: 'openai', loser: 'citadel', delta: 0, ts: 1_735_000_003_000 },
  { winner: 'anthropic', loser: 'stripe', delta: 0, ts: 1_735_000_004_000 },
  { winner: 'anthropic', loser: 'jane-street', delta: 0, ts: 1_735_000_005_000 },
  { winner: 'jane-street', loser: 'meta', delta: 0, ts: 1_735_000_006_000 },
  { winner: 'jane-street', loser: 'figma', delta: 0, ts: 1_735_000_007_000 },
  { winner: 'stripe', loser: 'vercel', delta: 0, ts: 1_735_000_008_000 },
  { winner: 'nvidia', loser: 'anduril', delta: 0, ts: 1_735_000_009_000 },
  // 3 upset picks (<40% implied win probability at INDEX_SCALE = 120)
  { winner: 'vercel', loser: 'google', delta: 0, ts: 1_735_000_010_000 },
  { winner: 'linear', loser: 'stripe', delta: 0, ts: 1_735_000_011_000 },
  { winner: 'figma', loser: 'citadel', delta: 0, ts: 1_735_000_012_000 },
];

test.describe('Personal My Tier List (/my-list)', () => {
  test('renders low-data empty state, populates from vote history, exports PNG, and clears cleanly', async ({ page }) => {
    await mockTierboardApi(page);

    // 1. Empty state (0 votes)
    await page.goto('/my-list');
    await expect(page.getByRole('heading', { name: 'Build your personal tier list' })).toBeVisible();
    await expect(page.getByTestId('mylist-progress-count')).toHaveText('0 of 3 votes cast');
    const cta = page.getByRole('link', { name: /Vote to build your tier list/i });
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute('href', '/');

    // 2. Seed localStorage with 12 matchups and reload
    await page.evaluate((records) => {
      localStorage.setItem('tierboard:voteHistory', JSON.stringify(records));
    }, SEEDED_HISTORY);

    await page.reload();

    // Verify editorial header and KPI strip
    await expect(page.getByRole('heading', { name: 'My Tier List', level: 1 })).toBeVisible();
    await expect(page.getByTestId('kpi-votes-cast')).toContainText('12');
    await expect(page.getByTestId('kpi-crowd-agreement')).toContainText('75.0%');
    await expect(page.getByTestId('kpi-upsets')).toContainText('3');
    await expect(page.getByTestId('kpi-top-sector')).toContainText('AI Lab');

    // Verify personal S / A / B / C / D tier rows and clickable chips
    const tierRows = page.getByTestId('tier-rows');
    await expect(tierRows.locator('[data-tier="S"]')).toContainText('OpenAI');
    await expect(tierRows.locator('[data-tier="S"]')).toContainText('3–0');
    await expect(tierRows.locator('[data-tier="S"]')).toContainText('Anthropic');
    await expect(tierRows.locator('[data-tier="A"]')).toContainText('Jane Street');
    await expect(tierRows.locator('[data-tier="A"]')).toContainText('2–1');
    await expect(tierRows.locator('[data-tier="B"]')).toContainText('Vercel');
    await expect(tierRows.locator('[data-tier="B"]')).toContainText('Figma');
    await expect(tierRows.locator('[data-tier="C"]')).toContainText('Stripe');
    await expect(tierRows.locator('[data-tier="C"]')).toContainText('1–2');
    await expect(tierRows.locator('[data-tier="D"]')).toContainText('Citadel');
    await expect(tierRows.locator('[data-tier="D"]')).toContainText('Meta');

    // Verify chip links point to /company/[id]
    const openaiChip = tierRows.locator('[data-tier="S"] a[href="/company/openai"]');
    await expect(openaiChip).toBeVisible();

    // Verify Favorite Sectors breakdown
    const sectorsCard = page.getByTestId('favorite-sectors');
    await expect(sectorsCard.locator('[data-sector="ai"]')).toContainText('100%');
    await expect(sectorsCard.locator('[data-sector="devtools"]')).toContainText('60%');
    await expect(sectorsCard.locator('[data-sector="quant"]')).toContainText('40%');

    // 3. Export PNG triggers a real .png download with valid PNG signature
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export PNG' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('tierboard-my-list.png');

    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();
    const pngBytes = fs.readFileSync(downloadedPath!);
    expect(pngBytes.length).toBeGreaterThan(5_000);
    // Standard PNG magic header: 89 50 4E 47 0D 0A 1A 0A
    expect(pngBytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    // 4. Copy Summary shows transient Copied state
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    const copyBtn = page.getByRole('button', { name: 'Copy Summary' });
    await copyBtn.click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();

    // 5. Clear Local History two-click confirmation resets back to empty state
    await page.getByRole('button', { name: 'Clear history' }).click();
    const confirmBtn = page.getByRole('button', { name: 'Confirm clear?' });
    await expect(confirmBtn).toBeVisible();
    await confirmBtn.click();

    await expect(page.getByTestId('mylist-progress-count')).toHaveText('0 of 3 votes cast');
    const storedAfterClear = await page.evaluate(() => localStorage.getItem('tierboard:voteHistory'));
    expect(storedAfterClear).toBeNull();
  });

  test('is responsive on 390x844 mobile with zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockTierboardApi(page);

    await page.addInitScript((records) => {
      localStorage.setItem('tierboard:voteHistory', JSON.stringify(records));
    }, SEEDED_HISTORY);

    await page.goto('/my-list');
    await expect(page.getByRole('heading', { name: 'My Tier List', level: 1 })).toBeVisible();
    await expect(page.getByTestId('kpi-votes-cast')).toContainText('12');

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
  });
});
