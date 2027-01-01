import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { MOCK_COMPANIES, mockTierboardApi } from './fixtures/mockApi';
import type { WorkPolicy } from '../lib/types';

const WORK_POLICIES: Record<string, WorkPolicy> = {
  openai: 'In-Office',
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

const COMPANIES_WITH_POLICY = MOCK_COMPANIES.map(c => ({
  ...c,
  work_policy: WORK_POLICIES[c.id] ?? null,
}));

async function setupCompaniesWithPolicy(page: Page) {
  await mockTierboardApi(page);
  await page.route('**/rest/v1/companies*', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(COMPANIES_WITH_POLICY),
    });
  });
}

async function unlockBoard(page: Page) {
  await page.goto('/board');
  await page.evaluate(() => {
    localStorage.setItem('tierboard:userVotes', '3');
  });
  await page.reload();
  await expect(page.locator('.lb-tbody a.lb-row').first()).toBeVisible();
}

const CAPTURE_DIR = process.env.CAPTURE_PR6_SCREENSHOTS
  ? path.resolve(process.cwd(), 'tmp-pr-board-filters-screenshots')
  : null;

test.describe('Board power filters & Top Movers 24h strip', () => {
  test('hides movers strip and disables filter chips while locked behind 3-vote gate', async ({ page }) => {
    await setupCompaniesWithPolicy(page);
    await page.goto('/board');

    await expect(page.locator('.lb-gate-card')).toBeVisible();
    await expect(page.getByTestId('movers-strip')).toHaveCount(0);

    const filterBar = page.getByTestId('board-quick-filters');
    await expect(filterBar).toBeVisible();
    await expect(filterBar.getByRole('button', { name: 'Public' })).toBeDisabled();
    await expect(filterBar.getByRole('button', { name: 'Remote' })).toBeDisabled();
    await expect(filterBar.getByRole('button', { name: 'Reset filters' })).toHaveCount(0);
  });

  test('renders Top Risers & Top Fallers (24h) strip and links to company pages', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setupCompaniesWithPolicy(page);
    await unlockBoard(page);

    const strip = page.getByTestId('movers-strip');
    await expect(strip).toBeVisible();

    // Top Risers (24h): Anthropic (+19.0), OpenAI (+14.0), Anduril (+12.0)
    const risers = page.getByTestId('movers-risers');
    await expect(risers).toContainText('Top Risers (24h)');
    const riserLinks = risers.locator('a');
    await expect(riserLinks).toHaveCount(3);
    await expect(riserLinks.nth(0)).toContainText('Anthropic');
    await expect(riserLinks.nth(0)).toContainText('+19.0');
    await expect(riserLinks.nth(0)).toHaveAttribute('href', '/company/anthropic');
    await expect(riserLinks.nth(1)).toContainText('OpenAI');
    await expect(riserLinks.nth(1)).toContainText('+14.0');
    await expect(riserLinks.nth(2)).toContainText('Anduril');
    await expect(riserLinks.nth(2)).toContainText('+12.0');

    // Top Fallers (24h): Meta (-7.0), Citadel (-4.0), Google (-3.0)
    const fallers = page.getByTestId('movers-fallers');
    await expect(fallers).toContainText('Top Fallers (24h)');
    const fallerLinks = fallers.locator('a');
    await expect(fallerLinks).toHaveCount(3);
    await expect(fallerLinks.nth(0)).toContainText('Meta');
    await expect(fallerLinks.nth(0)).toContainText('-7.0');
    await expect(fallerLinks.nth(0)).toHaveAttribute('href', '/company/meta');
    await expect(fallerLinks.nth(1)).toContainText('Citadel');
    await expect(fallerLinks.nth(1)).toContainText('-4.0');
    await expect(fallerLinks.nth(2)).toContainText('Google');
    await expect(fallerLinks.nth(2)).toContainText('-3.0');

    // Exact 7-column header preserved
    const headers = await page.locator('.lb-thead .th span:first-child').allTextContents();
    expect(headers).toEqual(['#', 'Company', 'Sector', 'Stage', 'HQ', 'Aura', '24h']);

    if (CAPTURE_DIR) {
      fs.mkdirSync(CAPTURE_DIR, { recursive: true });
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(CAPTURE_DIR, 'pr6-board-movers.png'), fullPage: false });
    }

    // Clicking a mover chip navigates to its company page
    await riserLinks.nth(0).click();
    await expect(page).toHaveURL(/\/company\/anthropic$/);
  });

  test('filters by Stage and Work Policy, updates results count, and resets cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setupCompaniesWithPolicy(page);
    await unlockBoard(page);

    const rows = page.locator('.lb-tbody a.lb-row');
    const filterBar = page.getByTestId('board-quick-filters');
    const resultsCount = page.locator('.lb-results-count');
    const totalCount = MOCK_COMPANIES.length;

    await expect(rows).toHaveCount(totalCount);
    await expect(resultsCount).toContainText('total votes');
    await expect(resultsCount).not.toContainText('Showing');

    // Single-toggle Stage filter: Public -> NVIDIA, Meta, Google (3)
    const publicChip = filterBar.getByRole('button', { name: 'Public' });
    await publicChip.click();
    await expect(publicChip).toHaveAttribute('aria-pressed', 'true');
    await expect(rows).toHaveCount(3);
    await expect(resultsCount).toContainText(`Showing 3 of ${totalCount}`);
    await expect(resultsCount).toContainText('total votes');

    // Click again to clear Stage filter
    await publicChip.click();
    await expect(publicChip).toHaveAttribute('aria-pressed', 'false');
    await expect(rows).toHaveCount(totalCount);
    await expect(filterBar.getByRole('button', { name: 'Reset filters' })).toHaveCount(0);

    // Combine Stage (Late) + Work Policy (Hybrid) -> Anthropic, Stripe, Figma (3)
    await filterBar.getByRole('button', { name: 'Late' }).click();
    await filterBar.getByRole('button', { name: 'Hybrid' }).click();
    await expect(rows).toHaveCount(3);
    await expect(page.locator('.lb-tbody')).toContainText('Anthropic');
    await expect(page.locator('.lb-tbody')).toContainText('Stripe');
    await expect(page.locator('.lb-tbody')).toContainText('Figma');
    await expect(page.locator('.lb-tbody')).not.toContainText('OpenAI');
    await expect(resultsCount).toContainText(`Showing 3 of ${totalCount}`);

    if (CAPTURE_DIR) {
      fs.mkdirSync(CAPTURE_DIR, { recursive: true });
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(CAPTURE_DIR, 'pr6-board-filtered.png'), fullPage: false });
    }

    // Reset filters clears all active filters including search and sector
    await page.locator('.lb-search input').fill('Stripe');
    await expect(rows).toHaveCount(1);

    const resetBtn = filterBar.getByRole('button', { name: 'Reset filters' });
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();

    await expect(rows).toHaveCount(totalCount);
    await expect(page.locator('.lb-search input')).toHaveValue('');
    await expect(filterBar.getByRole('button', { name: 'Late' })).toHaveAttribute('aria-pressed', 'false');
    await expect(filterBar.getByRole('button', { name: 'Hybrid' })).toHaveAttribute('aria-pressed', 'false');
    await expect(resetBtn).toHaveCount(0);
    await expect(resultsCount).not.toContainText('Showing');
  });

  test('hides movers strip gracefully when no company moved more than 0.5', async ({ page }) => {
    await mockTierboardApi(page);
    await page.route('**/rest/v1/companies*', async route => {
      const flatCompanies = MOCK_COMPANIES.map((c, idx) => ({
        ...c,
        delta_24h: idx % 3 === 0 ? 0.4 : idx % 3 === 1 ? -0.5 : 0,
      }));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(flatCompanies),
      });
    });

    await unlockBoard(page);
    await expect(page.getByTestId('movers-strip')).toHaveCount(0);
    await expect(page.locator('.lb-tbody a.lb-row')).toHaveCount(MOCK_COMPANIES.length);
  });

  test('renders cleanly on 390x844 mobile with zero horizontal page overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupCompaniesWithPolicy(page);
    await unlockBoard(page);

    await expect(page.getByTestId('board-quick-filters')).toBeVisible();
    await expect(page.getByTestId('movers-strip')).toBeVisible();
    await expect(page.locator('.lb-table')).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    if (CAPTURE_DIR) {
      fs.mkdirSync(CAPTURE_DIR, { recursive: true });
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(CAPTURE_DIR, 'pr6-board-mobile.png'), fullPage: false });
    }
  });
});
