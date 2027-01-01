import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

const CAPTURE_DIR =
  process.env.CAPTURE_SECTORS_SCREENSHOTS === '1'
    ? path.resolve(process.cwd(), 'tmp-pr-sectors-screenshots')
    : null;

test.describe('Sector Power Rankings (/sectors)', () => {
  test('renders KPI strip, shared-axis distributions, sorting, low-sample filter, and inline sector roster', async ({ page }) => {
    await mockTierboardApi(page);
    if (CAPTURE_DIR) fs.mkdirSync(CAPTURE_DIR, { recursive: true });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/sectors');

    // Editorial header & 4 KPI summary cards
    await expect(page.getByRole('heading', { name: 'Sector Power Rankings', level: 1 })).toBeVisible();
    const kpiRegion = page.getByRole('region', { name: 'Sector KPI Summary' });
    await expect(kpiRegion).toContainText('Highest Avg Sector');
    await expect(kpiRegion).toContainText('Fastest 24h Momentum');
    await expect(kpiRegion).toContainText('Widest Spread');
    await expect(kpiRegion).toContainText('Total Sectors Indexed');

    // Sector rows and inline SVG box-and-whisker distributions
    const rows = page.locator('[data-sector-id]');
    await expect(rows.first()).toBeVisible();
    const initialCount = await rows.count();
    expect(initialCount).toBeGreaterThanOrEqual(5);

    const aiRow = page.locator('[data-sector-id="ai"]');
    await expect(aiRow).toBeVisible();
    await expect(aiRow.locator('svg[role="img"]')).toHaveAttribute('aria-label', /AI Lab Aura distribution/);

    if (CAPTURE_DIR) {
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(CAPTURE_DIR, 'pr13-sectors-overview.png'),
        fullPage: true,
      });
    }

    // Sort controls work and update active state
    const sortGroup = page.getByRole('group', { name: 'Sort sectors' });
    const momentumBtn = sortGroup.getByRole('button', { name: /24h Momentum/i });
    await momentumBtn.click();
    await expect(momentumBtn).toHaveAttribute('aria-pressed', 'true');
    const firstAfterMomentum = await rows.first().getAttribute('data-sector-id');
    expect(firstAfterMomentum).toBeTruthy();

    // Sort by Companies (AI Lab has 4 in mock data, most of any sector)
    const companiesBtn = sortGroup.getByRole('button', { name: /Companies/i });
    await companiesBtn.click();
    await expect(companiesBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(rows.first()).toHaveAttribute('data-sector-id', 'ai');

    // Return to Avg Aura default sort
    await sortGroup.getByRole('button', { name: /Avg Aura/i }).click();

    // Hide low-sample (< 3) toggle reduces row count
    const lowSampleToggle = page.getByLabel(/Hide low-sample/i);
    await lowSampleToggle.check();
    const filteredCount = await rows.count();
    expect(filteredCount).toBeLessThan(initialCount);
    expect(filteredCount).toBeGreaterThanOrEqual(3);
    await expect(page.locator('[data-sector-id="fintech"]')).toHaveCount(0);
    await expect(page.locator('[data-sector-id="ai"]')).toBeVisible();
    await lowSampleToggle.uncheck();
    await expect(rows).toHaveCount(initialCount);

    // Expand AI Lab row to reveal inline Sector Roster + deep links
    await aiRow.locator('[role="button"]').first().click();
    const roster = page.getByTestId('sector-roster-ai');
    await expect(roster).toBeVisible();
    await expect(roster).toContainText('AI Lab Sector Roster');
    await expect(roster).toContainText('OpenAI');
    await expect(roster).toContainText('Anthropic');
    await expect(roster.locator('.tier-emblem').first()).toBeVisible();
    await expect(roster.locator('a[href="/arena/ai"]')).toBeVisible();
    await expect(roster.locator('a[href="/board"]')).toBeVisible();

    if (CAPTURE_DIR) {
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(CAPTURE_DIR, 'pr13-sectors-expanded.png'),
        fullPage: true,
      });
    }

    // Leader logo links directly to /company/[id]
    const leaderLink = aiRow.locator('a[href="/company/openai"]').first();
    await expect(leaderLink).toBeVisible();
    await leaderLink.click();
    await expect(page).toHaveURL(/\/company\/openai$/);
  });

  test('renders cleanly on 390x844 mobile viewport with zero horizontal overflow', async ({ page }) => {
    await mockTierboardApi(page);
    if (CAPTURE_DIR) fs.mkdirSync(CAPTURE_DIR, { recursive: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/sectors');

    await expect(page.getByRole('heading', { name: 'Sector Power Rankings', level: 1 })).toBeVisible();
    const aiRow = page.locator('[data-sector-id="ai"]');
    await expect(aiRow).toBeVisible();

    // Expand AI Lab on mobile too and confirm zero horizontal overflow
    await aiRow.locator('[role="button"]').first().click();
    await expect(page.getByTestId('sector-roster-ai')).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    if (CAPTURE_DIR) {
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(CAPTURE_DIR, 'pr13-sectors-mobile.png'),
        fullPage: true,
      });
    }
  });
});
