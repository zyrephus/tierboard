import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Flow 2: Leaderboard gate, filtering, sorting, and company suggestions', () => {
  test('gates rows before 3 votes, then supports search, sector filter, sorting, and suggestions', async ({ page }) => {
    const api = await mockTierboardApi(page);

    // 1. Fresh visitor with 0 votes sees the 3-vote gate past row 10
    await page.goto('/board');
    await expect(page.locator('.lb-gate-card')).toBeVisible();
    await expect(page.locator('.lb-gate-card')).toContainText('Vote 3 times to see the full board.');
    await expect(page.locator('.lb-search input')).toBeDisabled();

    // 2. Unlock the board (simulating a user who has cast 3 votes)
    await page.evaluate(() => {
      localStorage.setItem('tierboard:userVotes', '3');
    });
    await page.reload();

    await expect(page.locator('.lb-gate')).toHaveCount(0);
    // Use `a.lb-row` to match loaded company rows and ignore `<div class="lb-row">` skeletons
    const rows = page.locator('.lb-tbody a.lb-row');
    await expect(rows.first()).toBeVisible();
    const totalCount = await rows.count();
    expect(totalCount).toBeGreaterThan(10);

    // Verify streamlined columns: # | Company | Sector | Stage | HQ | Aura | 24h (no Votes / Movement)
    const headers = await page.locator('.lb-thead .th span:first-child').allTextContents();
    expect(headers).toEqual(['#', 'Company', 'Sector', 'Stage', 'HQ', 'Aura', '24h']);
    await expect(rows.first().locator('.cell-stage')).toBeVisible();
    await expect(rows.first().locator('.cell-hq')).toBeVisible();

    // 3. Search by company name
    const searchInput = page.locator('.lb-search input');
    await expect(searchInput).toBeEnabled();
    await searchInput.fill('Stripe');
    await expect(rows.first().locator('.row-name')).toHaveText('Stripe');
    const stripeMatches = await rows.count();
    expect(stripeMatches).toBeGreaterThanOrEqual(1);
    expect(stripeMatches).toBeLessThan(totalCount);

    // Clear search
    await page.locator('.lb-search .clear-btn').click();
    await expect(rows).toHaveCount(totalCount);

    // 4. Filter by sector ("AI Lab")
    await page.getByRole('button', { name: /All sectors/i }).click();
    await page.locator('.cohort-menu .cohort-opt', { hasText: 'AI Lab' }).click();

    await expect(page.locator('.lb-tbody')).toContainText('OpenAI');
    await expect(page.locator('.lb-tbody')).toContainText('Anthropic');
    await expect(page.locator('.lb-tbody')).not.toContainText('Stripe');
    const aiCount = await rows.count();
    expect(aiCount).toBeGreaterThanOrEqual(2);
    expect(aiCount).toBeLessThan(totalCount);

    // 5. Sort by 24h delta descending
    const trendHeader = page.locator('.lb-thead .th', { hasText: '24h' });
    await trendHeader.click();
    await expect(trendHeader).toHaveClass(/active/);
    await expect(trendHeader.locator('.th-arrow')).toHaveText('↓');

    await page.waitForTimeout(300);
    await page.screenshot({
      path: 'e2e/screenshots/flow-2-leaderboard-filtered.png',
      fullPage: false,
    });

    // 6. Open "+ Missing a company?" modal and submit a suggestion
    await page.getByRole('button', { name: '+ Missing a company?' }).click();
    const dialog = page.getByRole('dialog', { name: 'Suggest a company' });
    await expect(dialog).toBeVisible();

    await dialog.getByPlaceholder('e.g. Palantir').fill('Palantir');
    await dialog.getByPlaceholder('One-line description').fill('Enterprise AI and defense data platforms');
    await dialog.locator('.modal-sector-chip', { hasText: 'AI Lab' }).click();
    await dialog.locator('.modal-sector-chip', { hasText: 'Defense' }).click();

    await page.screenshot({
      path: 'e2e/screenshots/flow-2-suggest-modal.png',
      fullPage: false,
    });

    await dialog.getByRole('button', { name: 'Submit suggestion' }).click();

    await expect(dialog.locator('.modal-success')).toContainText("Thanks — we'll review your suggestion.");
    expect(api.suggestions).toHaveLength(1);
    expect(api.suggestions[0]).toEqual({
      type: 'missing_company',
      companyName: 'Palantir',
      tagline: 'Enterprise AI and defense data platforms',
      sectors: ['ai', 'defense'],
    });

    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('sorts sector dropdown alphabetically below All sectors and scrolls on shorter viewports', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await mockTierboardApi(page);

    await page.goto('/board');
    await page.evaluate(() => {
      localStorage.setItem('tierboard:userVotes', '3');
    });
    await page.reload();

    await page.getByRole('button', { name: /All sectors/i }).click();
    const menu = page.locator('.cohort-menu.sector-menu');
    await expect(menu).toBeVisible();

    const labels = await menu.locator('.cohort-opt span:first-child').allTextContents();
    expect(labels[0]).toBe('All sectors');

    const sectorLabels = labels.slice(1);
    const expectedSorted = [...sectorLabels].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
    expect(sectorLabels).toEqual(expectedSorted);

    const metrics = await menu.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        overflowY: style.overflowY,
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
      };
    });
    expect(metrics.overflowY).toBe('auto');
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    expect(metrics.clientHeight).toBeLessThanOrEqual(320);

    const lastOption = menu.locator('.cohort-opt').last();
    await lastOption.scrollIntoViewIfNeeded();
    await expect(lastOption).toBeVisible();
    await lastOption.click();
    await expect(menu).toHaveCount(0);
  });
});
