import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Head-to-Head Company Comparison Arena (/compare)', () => {
  test('picker builds comparison, navigates to /compare/[slug], swaps sides, switches chart range, and handles invalid slugs', async ({ page }) => {
    await mockTierboardApi(page);

    // 1. Open /compare picker page
    await page.goto('/compare');
    await expect(
      page.getByRole('heading', { name: 'Compare any two companies head-to-head', level: 1 }),
    ).toBeVisible();

    const compareBtn = page.getByRole('button', { name: /Compare →/ });
    await expect(compareBtn).toBeDisabled();

    // Popular rivalries grid renders curated cards
    const rivalryLink = page.getByRole('link', { name: /Frontier AI.*OpenAI.*Anthropic/i });
    await expect(rivalryLink).toBeVisible();

    // Pick Company A = OpenAI
    const inputA = page.getByRole('combobox', { name: 'Company A' });
    await inputA.fill('OpenAI');
    await page.getByRole('option', { name: /OpenAI/i }).locator('button').click();
    await expect(compareBtn).toBeDisabled();

    // Company B excludes OpenAI (disabled in dropdown), then select Anthropic
    const inputB = page.getByRole('combobox', { name: 'Company B' });
    await inputB.fill('OpenAI');
    const excludedOpt = page.getByRole('option', { name: /OpenAI/i }).locator('button');
    await expect(excludedOpt).toBeDisabled();

    await inputB.fill('Anthropic');
    await page.getByRole('option', { name: /Anthropic/i }).locator('button').click();
    await expect(compareBtn).toBeEnabled();

    // Submit navigates to /compare/openai-vs-anthropic
    await compareBtn.click();
    await expect(page).toHaveURL(/\/compare\/openai-vs-anthropic$/);

    // 2. Verify comparison arena contents
    await expect(
      page.getByRole('heading', { name: /OpenAI\s+vs\s+Anthropic/i, level: 1 }),
    ).toBeVisible();

    // Two collectible company cards
    await expect(page.locator('.cc-card--detail')).toHaveCount(2);

    // Bradley-Terry Win Probability bar (OpenAI 1920 vs Anthropic 1905 -> 57% vs 43%)
    const probSection = page.getByRole('region', { name: 'Bradley-Terry win probability' });
    await expect(probSection).toContainText('57%');
    await expect(probSection).toContainText('43%');

    // Side-by-side spec table rows
    const specTable = page.getByRole('table', { name: 'Company specs comparison' });
    for (const metric of [
      'Rank',
      'Aura',
      '24h',
      'Stage',
      'Valuation',
      'Team Size',
      'Work Policy',
      'Founded',
      'HQ',
      'Core Focus',
      'Funding',
    ]) {
      await expect(specTable.getByRole('rowheader', { name: metric, exact: true })).toBeVisible();
    }

    // Shared & unique office hubs (mock: OpenAI has SF, NY, London, Dublin; Anthropic has SF, NY, London)
    const officesSection = page.getByRole('region', { name: 'Office hubs comparison' });
    await expect(officesSection).toContainText('3 shared');
    await expect(officesSection).toContainText('San Francisco');
    await expect(officesSection).toContainText('Dublin');

    // Dual-line Aura history chart renders & switches timeframe
    const chartSection = page.getByRole('region', { name: 'Dual-line Aura history' });
    const chartSvg = chartSection.locator('svg[role="img"]');
    await expect(chartSvg).toBeVisible();
    const allTab = chartSection.getByRole('tab', { name: 'ALL' });
    await allTab.click();
    await expect(allTab).toHaveAttribute('aria-selected', 'true');
    await expect(chartSvg).toHaveAttribute('aria-label', /ALL/);

    // Copy link button gives feedback
    const copyBtn = page.getByRole('button', { name: 'Copy link' });
    await copyBtn.click();
    await expect(page.getByRole('button', { name: /Copied link/i })).toBeVisible();

    // Swap sides reverses URL and flips probability sides
    await page.getByRole('button', { name: /Swap sides/i }).click();
    await expect(page).toHaveURL(/\/compare\/anthropic-vs-openai$/);
    await expect(
      page.getByRole('heading', { name: /Anthropic\s+vs\s+OpenAI/i, level: 1 }),
    ).toBeVisible();

    // 3. Hyphenated company IDs work cleanly
    await page.goto('/compare/jane-street-vs-hudson-river');
    await expect(
      page.getByRole('heading', { name: /Jane Street\s+vs\s+Hudson River Trading/i, level: 1 }),
    ).toBeVisible();

    // 4. Invalid slug displays helpful not-found state with picker link
    await page.goto('/compare/not-a-real-company-vs-nobody');
    await expect(page.getByRole('heading', { name: 'Comparison not found', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open comparison picker' })).toHaveAttribute('href', '/compare');
  });

  test('renders cleanly on 390x844 mobile with zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockTierboardApi(page);

    await page.goto('/compare/openai-vs-anthropic');
    await expect(
      page.getByRole('heading', { name: /OpenAI\s+vs\s+Anthropic/i, level: 1 }),
    ).toBeVisible();
    await expect(page.locator('.cc-card--detail')).toHaveCount(2);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
  });
});
