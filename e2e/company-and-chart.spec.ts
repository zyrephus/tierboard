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
    await page.locator('.lb-row', { hasText: 'OpenAI' }).click();
    await expect(page).toHaveURL(/\/company\/openai$/);

    await expect(page.getByRole('heading', { name: 'OpenAI', level: 1 })).toBeVisible();
    await expect(page.locator('.co-rank-num')).toHaveText('#1');
    await expect(page.locator('.co-stats')).toContainText('Prestige');
    await expect(page.locator('.co-stats')).toContainText('in AI Lab');
    await expect(page.getByRole('img', { name: 'Prestige history' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Model favors OpenAI over' })).toBeVisible();
    await expect(page.locator('.co-peer').first()).toBeVisible();
    await expect(page.locator('.co-offices')).toContainText('San Francisco');
    await expect(page.locator('.co-offices')).toContainText('HQ');

    // Wait briefly for count-up animation to settle before screenshot
    await page.waitForTimeout(500);
    await page.screenshot({
      path: 'e2e/screenshots/flow-3a-company-profile.png',
      fullPage: true,
    });

    // 2. Open the Chart page with a deterministic starting set of companies
    await page.goto('/chart?company=openai,anthropic,jane-street');

    const chartSvg = page.locator('.chart-plot svg');
    await expect(chartSvg).toBeVisible();
    await expect(page.locator('.watchlist .wrow')).toHaveCount(3);

    // Remove Jane Street and add Stripe via the watchlist search
    await page.getByRole('button', { name: 'Remove Jane Street' }).click();
    await expect(page.locator('.watchlist .wrow')).toHaveCount(2);

    const addInput = page.getByLabel('Add a company to the chart');
    await addInput.fill('Stripe');
    await page.locator('.wadd-list button', { hasText: 'Stripe' }).click();
    await expect(page.locator('.watchlist .wrow')).toHaveCount(3);
    await expect(page.locator('.watchlist')).toContainText('Stripe');

    // Switch time range from 1D to 3M
    const range3M = page.getByRole('tab', { name: '3M' });
    await expect(range3M).toBeEnabled();
    await range3M.click();
    await expect(range3M).toHaveAttribute('aria-selected', 'true');
    await expect(chartSvg).toHaveAttribute('aria-label', /Stripe.*3M|3M/);

    // Let chart tween finish before capturing screenshot
    await page.waitForTimeout(450);
    await page.screenshot({
      path: 'e2e/screenshots/flow-3b-prestige-chart.png',
      fullPage: false,
    });
  });
});
