import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Flow 3: Company profile deep dive and historical prestige chart', () => {
  test('inspects a company profile from the board and compares companies on the chart', async ({ page }) => {
    await mockTierboardApi(page);

    // Pre-unlock board so all rows are clickable
    await page.addInitScript(() => {
      localStorage.setItem('tierboard:userVotes', '3');
    });

    // 1. Navigate from leaderboard to OpenAI company profile
    await page.goto('/board');
    const openaiRow = page.locator('.lb-row', { hasText: 'OpenAI' }).first();
    await expect(openaiRow).toBeVisible();
    await openaiRow.click();
    await expect(page).toHaveURL(/\/company\//);

    await expect(page.getByRole('heading', { name: 'OpenAI', level: 1 })).toBeVisible();
    await expect(page.locator('.co-breadcrumb')).toContainText('Board');
    await expect(page.locator('.co-breadcrumb')).toContainText('AI Lab');
    await expect(page.locator('.co-rank-num')).toHaveText(/^#\d+$/);
    await expect(page.locator('.co-brief-item')).toHaveCount(3);
    await expect(page.locator('.co-stats')).toContainText('Prestige');
    await expect(page.locator('.co-stats')).toContainText('in AI Lab');
    await expect(page.locator('.co-meta-grid')).toContainText('Expected Win Rate');
    await expect(page.getByRole('heading', { name: 'Rivals & Matchups' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Toss-up rivals' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Model favors OpenAI over' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Toughest matchups' })).toBeVisible();
    await expect(page.locator('.co-peer').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Prestige history' })).toBeVisible();
    await expect(page.locator('.co-history-stats')).toContainText('Peak Aura');
    await expect(page.getByRole('heading', { name: 'Global office hubs' })).toBeVisible();
    await expect(page.locator('.co-office-regions')).toContainText('North America');
    await expect(page.locator('.co-office-regions')).toContainText('Europe');
    await expect(page.locator('.co-office .co-hq').first()).toHaveText('HQ');

    // Sticky right rail: collectible card, about/website, vote CTA, closest rivals
    await expect(page.locator('.co-rail .cc-card--detail')).toBeVisible();
    const voteCta = page.locator('.co-vote-cta');
    await expect(voteCta).toContainText('Put OpenAI in a matchup');
    await expect(voteCta).toHaveAttribute('href', '/?company=openai');
    await expect(page.getByRole('heading', { name: 'Closest rivals' })).toBeVisible();
    await expect(page.locator('.co-rival-row').first()).toBeVisible();

    // No horizontal overflow on desktop
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(desktopOverflow).toBe(false);

    // Wait briefly for count-up animation and logos to settle before screenshot
    await page.waitForTimeout(600);
    await page.screenshot({
      path: 'e2e/screenshots/flow-3a-company-profile.png',
      fullPage: true,
    });

    // 2. Navigate to the Chart tab via topbar
    await page.getByRole('link', { name: /Chart/i }).click();
    await expect(page).toHaveURL(/\/chart$/);

    const chartSvg = page.locator('.chart-plot svg');
    await expect(chartSvg).toBeVisible();
    const watchlistRows = page.locator('.watchlist .wrow');
    await expect(watchlistRows.first()).toBeVisible();

    const initialCount = await watchlistRows.count();
    expect(initialCount).toBeGreaterThanOrEqual(2);

    // Remove the first company from the watchlist
    await watchlistRows.first().locator('.wremove').click();
    await expect(watchlistRows).toHaveCount(initialCount - 1);

    // Add a well-known company that is not currently in the watchlist
    const currentNames = await watchlistRows.locator('.wname').allTextContents();
    const candidates = ['Stripe', 'OpenAI', 'Anthropic', 'NVIDIA', 'Google', 'Meta', 'Figma'];
    const toAdd = candidates.find(name => !currentNames.includes(name)) ?? 'Stripe';

    const addInput = page.getByLabel('Add a company to the chart');
    await addInput.fill(toAdd);
    await page.locator('.wadd-list button', { hasText: toAdd }).first().click();
    await expect(watchlistRows).toHaveCount(initialCount);
    await expect(page.locator('.watchlist')).toContainText(toAdd);

    // Switch to the widest enabled time range tab (e.g. ALL / 1Y / 3M / 1W)
    const rangeTabs = page.locator('.range-tabs button[role="tab"]:not([disabled])');
    const targetTab = rangeTabs.last();
    const targetRange = (await targetTab.textContent())?.trim() ?? 'ALL';
    await targetTab.click();
    await expect(targetTab).toHaveAttribute('aria-selected', 'true');
    await expect(chartSvg).toHaveAttribute('aria-label', new RegExp(targetRange), { timeout: 15_000 });

    // Let chart tween finish before capturing screenshot
    await page.waitForTimeout(500);
    await page.screenshot({
      path: 'e2e/screenshots/flow-3b-prestige-chart.png',
      fullPage: false,
    });
  });

  test('renders company profile cleanly on mobile with zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockTierboardApi(page);

    await page.goto('/company/openai');
    await expect(page.getByRole('heading', { name: 'OpenAI', level: 1 })).toBeVisible();
    await expect(page.locator('.co-rail .cc-card--detail')).toBeVisible();
    await expect(page.locator('.co-vote-cta')).toHaveAttribute('href', '/?company=openai');
    await expect(page.locator('.co-office-regions')).toContainText('North America');

    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBe(false);
  });
});
