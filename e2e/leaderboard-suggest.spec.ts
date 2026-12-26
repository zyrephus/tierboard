import { test, expect } from '@playwright/test';
import { mockTierboardApi, MOCK_COMPANIES } from './fixtures/mockApi';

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
    const rows = page.locator('.lb-tbody .lb-row');
    await expect(rows).toHaveCount(MOCK_COMPANIES.length);

    // 3. Search by company name
    const searchInput = page.locator('.lb-search input');
    await expect(searchInput).toBeEnabled();
    await searchInput.fill('Stripe');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator('.row-name')).toHaveText('Stripe');

    // Clear search
    await page.locator('.lb-search .clear-btn').click();
    await expect(rows).toHaveCount(MOCK_COMPANIES.length);

    // 4. Filter by sector ("AI Lab")
    await page.getByRole('button', { name: /All sectors/i }).click();
    await page.locator('.cohort-menu .cohort-opt', { hasText: 'AI Lab' }).click();

    // OpenAI, Anthropic, NVIDIA, Google DeepMind all carry the 'ai' sector
    await expect(rows).toHaveCount(4);
    await expect(page.locator('.lb-tbody')).toContainText('OpenAI');
    await expect(page.locator('.lb-tbody')).toContainText('Anthropic');
    await expect(page.locator('.lb-tbody')).toContainText('NVIDIA');
    await expect(page.locator('.lb-tbody')).toContainText('Google DeepMind');
    await expect(page.locator('.lb-tbody')).not.toContainText('Stripe');

    // 5. Sort by 24h delta descending -> Anthropic (+19) moves to the top
    await page.locator('.lb-thead .th', { hasText: '24h' }).click();
    await expect(rows.first().locator('.row-name')).toHaveText('Anthropic');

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
});
