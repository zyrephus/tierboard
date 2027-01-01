import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Daily Rivalry (/daily)', () => {
  test('renders unbiased pre-vote matchup, votes via click, reveals verdict, and persists on reload', async ({ page }) => {
    const api = await mockTierboardApi(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/daily');

    // Editorial header: DAILY RIVALRY · #N and live HH:MM:SS countdown
    await expect(page.getByTestId('daily-eyebrow')).toContainText(/DAILY RIVALRY · #\d+/);
    await expect(page.getByTestId('daily-countdown')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
    await expect(page.getByRole('heading', { name: 'Would you rather work at' })).toBeVisible();

    // Two unbiased voting cards side-by-side — NO rank, tier emblem, or Aura leaked pre-vote
    const cards = page.locator('button.cc-card');
    await expect(cards).toHaveCount(2);
    await expect(page.locator('.tier-emblem')).toHaveCount(0);
    await expect(page.getByTestId('daily-verdict')).toHaveCount(0);
    await expect(page.locator('[data-testid^="daily-reveal-"]')).toHaveCount(0);

    const leftName = (await cards.nth(0).locator('.card-name').textContent())?.trim() ?? '';
    const rightName = (await cards.nth(1).locator('.card-name').textContent())?.trim() ?? '';
    expect(leftName.length).toBeGreaterThan(0);
    expect(rightName.length).toBeGreaterThan(0);
    expect(leftName).not.toEqual(rightName);

    // Vote for the left card
    await cards.nth(0).click();

    // Records vote through /api/vote with source: 'random'
    await expect.poll(() => api.votes.length).toBe(1);
    expect(api.votes[0].source).toBe('random');

    // Verdict state: cards become articles, tier emblems + #rank + Aura revealed for both
    await expect(page.locator('button.cc-card')).toHaveCount(0);
    await expect(page.locator('article.cc-card')).toHaveCount(2);
    await expect(page.locator('[data-testid^="daily-reveal-"]')).toHaveCount(2);
    await expect(page.locator('[data-testid^="daily-reveal-"]').nth(0)).toContainText(/#\d+/);
    await expect(page.locator('[data-testid^="daily-reveal-"]').nth(0)).toContainText('Aura');
    await expect(page.locator('[data-testid^="daily-reveal-"]').nth(1)).toContainText(/#\d+/);
    await expect(page.locator('[data-testid^="daily-reveal-"]').nth(1)).toContainText('Aura');

    // Model Agreement Bar, streak chip, copy button, and links
    const verdict = page.getByTestId('daily-verdict');
    await expect(verdict).toBeVisible();
    await expect(page.getByTestId('daily-model-agreement')).toHaveText(
      /^\d+% (model favorite|hot take)$/,
    );
    await expect(page.getByTestId('daily-verdict-streak')).toHaveText('1-day streak');
    await expect(page.getByTestId('daily-header-streak')).toHaveText('1-day streak');

    // Copy result button transitions transiently to "Copied"
    const copyBtn = page.getByTestId('daily-copy-btn');
    await expect(copyBtn).toHaveText('Copy result');
    await copyBtn.click();
    await expect(copyBtn).toHaveText('Copied');

    // Links to /compare/<a-vs-b> and /
    const compareLink = verdict.getByRole('link', { name: /Full breakdown/i });
    await expect(compareLink).toHaveAttribute('href', /^\/compare\/[a-z0-9-]+-vs-[a-z0-9-]+$/);
    const keepVotingLink = verdict.getByRole('link', { name: /Keep voting/i });
    await expect(keepVotingLink).toHaveAttribute('href', '/');

    // Persisted in localStorage and survives reload without allowing a second vote
    const stored = await page.evaluate(() => localStorage.getItem('tierboard:dailyState'));
    expect(stored).toBeTruthy();

    await page.reload();
    await expect(page.getByTestId('daily-verdict')).toBeVisible();
    await expect(page.locator('button.cc-card')).toHaveCount(0);
    await expect(page.getByTestId('daily-verdict-streak')).toHaveText('1-day streak');
  });

  test('supports keyboard shortcut voting and has zero horizontal overflow on 390x844 mobile', async ({ page }) => {
    const api = await mockTierboardApi(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/daily');

    await expect(page.locator('button.cc-card')).toHaveCount(2);

    // Zero horizontal overflow before vote
    const overflowBefore = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflowBefore).toBeLessThanOrEqual(0);

    // Vote via keyboard shortcut ('2' picks right card)
    await page.keyboard.press('2');
    await expect.poll(() => api.votes.length).toBe(1);
    await expect(page.getByTestId('daily-verdict')).toBeVisible();

    // Zero horizontal overflow after vote
    const overflowAfter = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflowAfter).toBeLessThanOrEqual(0);
  });
});
