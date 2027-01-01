import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Chart presets, shareable URLs, and period delta summary', () => {
  test('applies presets, syncs URL with range, shows period deltas, and copies shareable link', async ({ page }) => {
    await mockTierboardApi(page);

    // Stub clipboard.writeText so we can assert the exact copied URL deterministically.
    await page.addInitScript(() => {
      const store = { lastCopied: '' };
      (window as unknown as { __copiedStore: typeof store }).__copiedStore = store;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            store.lastCopied = text;
          },
        },
      });
    });

    await page.goto('/chart');
    await expect(page.locator('.chart-plot svg')).toBeVisible();

    const presetGroup = page.getByRole('group', { name: 'Chart preset groups' });
    await expect(presetGroup).toBeVisible();
    for (const label of ['Top 5', 'AI Frontier', 'Quant', 'Big Tech', 'Dev Tools', 'Fintech']) {
      await expect(presetGroup.getByRole('button', { name: label })).toBeVisible();
    }

    // Apply AI Frontier preset
    const aiPreset = presetGroup.getByRole('button', { name: 'AI Frontier' });
    await aiPreset.click();
    await expect(aiPreset).toHaveAttribute('aria-pressed', 'true');

    const watchlistNames = page.locator('.watchlist .wrow .wname');
    await expect(watchlistNames).toHaveText([
      'OpenAI',
      'Anthropic',
      'NVIDIA',
      'Google DeepMind',
    ]);
    await expect(page).toHaveURL(/\/chart\?company=openai,anthropic,nvidia,deepmind&range=1D$/);

    // Period deltas render alongside watchlist rows
    const deltas = page.locator('.watchlist .wrow [data-testid="period-delta"]');
    await expect(deltas).toHaveCount(4);
    await expect(deltas.first()).toContainText(/[+-]?\d+/);
    await expect(deltas.first()).toContainText('1D');

    // Switch to 3M range and verify URL + period delta range label update
    const tab3M = page.locator('.range-tabs button[role="tab"]', { hasText: '3M' });
    await expect(tab3M).toBeEnabled();
    await tab3M.click();
    await expect(tab3M).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/\/chart\?company=openai,anthropic,nvidia,deepmind&range=3M$/);
    await expect(deltas.first()).toContainText('3M');

    // Copy link button copies exact shareable URL and shows transient Copied state
    const copyBtn = page.locator('.chart-foot button', { hasText: 'Copy link' });
    await copyBtn.click();
    await expect(page.locator('.chart-foot button', { hasText: 'Copied' })).toBeVisible();

    const copiedUrl = await page.evaluate(
      () => (window as unknown as { __copiedStore: { lastCopied: string } }).__copiedStore.lastCopied,
    );
    expect(copiedUrl).toMatch(/\/chart\?company=openai,anthropic,nvidia,deepmind&range=3M$/);
  });

  test('restores exact selection and timeframe from ?company= and ?range= deep-link', async ({ page }) => {
    await mockTierboardApi(page);

    await page.goto('/chart?company=openai,anthropic&range=3M');
    await expect(page.locator('.chart-plot svg')).toBeVisible();

    const watchlistNames = page.locator('.watchlist .wrow .wname');
    await expect(watchlistNames).toHaveText(['OpenAI', 'Anthropic']);

    const tab3M = page.locator('.range-tabs button[role="tab"]', { hasText: '3M' });
    await expect(tab3M).toHaveAttribute('aria-selected', 'true');

    const deltas = page.locator('.watchlist .wrow [data-testid="period-delta"]');
    await expect(deltas).toHaveCount(2);
    await expect(deltas.first()).toContainText('3M');
  });
});
