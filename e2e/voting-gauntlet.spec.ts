import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Flow 1: Pairwise voting, gauntlet streak, and leaderboard unlock', () => {
  test('votes in matchups, carries reigning champion, skips, and unlocks the full board', async ({ page }) => {
    const api = await mockTierboardApi(page);

    await page.goto('/');

    // Wait for matchup cards to load
    await expect(page.getByRole('heading', { name: 'Would you rather work at' })).toBeVisible();
    const cards = page.locator('button.company-card');
    await expect(cards).toHaveCount(2);

    const userVotesNum = page.locator('.meta-stat', { hasText: 'your votes' }).locator('.meta-num');
    await expect(userVotesNum).toHaveText('000');

    // Capture the left company name and vote for it
    const firstWinnerName = (await cards.nth(0).locator('.card-name').textContent())?.trim() ?? '';
    expect(firstWinnerName.length).toBeGreaterThan(0);

    await cards.nth(0).click();

    // Vote 1: user votes increment, vote API is called, and winner becomes reigning champion (1-0)
    await expect(userVotesNum).toHaveText('001');
    await expect(page.locator('.vote-result .result-line')).toContainText(firstWinnerName);
    await expect(page.locator('.meta-streak')).toContainText('1-0');
    await expect(page.locator('.meta-streak')).toContainText(`${firstWinnerName} reigning`);
    await expect(cards.nth(0).locator('.card-name')).toHaveText(firstWinnerName);

    expect(api.votes).toHaveLength(1);
    expect(api.votes[0]).toMatchObject({
      cohort: 'all',
      source: 'random',
    });

    // Give any newly-mounted challenger logo a moment to paint before screenshot
    await page.waitForTimeout(300);
    await page.screenshot({
      path: 'e2e/screenshots/flow-1-voting-gauntlet.png',
      fullPage: false,
    });

    // Wait for the 2s voting cooldown to finish before next interaction
    const skipHint = page.locator('.footer-keys .key-hint', { hasText: 'skip' });
    await expect(skipHint).toHaveCSS('cursor', 'pointer', { timeout: 5_000 });

    // Vote 2: pick the reigning champion again -> streak becomes 2-0 and source is 'gauntlet'
    await cards.nth(0).click();
    await expect(userVotesNum).toHaveText('002');
    await expect(page.locator('.meta-streak')).toContainText('2-0');
    expect(api.votes).toHaveLength(2);
    expect(api.votes[1].source).toBe('gauntlet');

    // Wait for cooldown, then skip -> clears gauntlet champion and draws a fresh pair
    await expect(skipHint).toHaveCSS('cursor', 'pointer', { timeout: 5_000 });
    await skipHint.click();
    await expect(page.locator('.meta-streak')).toHaveCount(0);

    // Vote 3: pick the right-hand card -> reaches 3 votes (unlock threshold for full leaderboard)
    await cards.nth(1).click();
    await expect(userVotesNum).toHaveText('003');
    expect(api.votes).toHaveLength(3);

    // Navigate to the Board tab and verify the 3-vote gate is unlocked (more than 10 free rows visible)
    await page.getByRole('link', { name: /Board/i }).click();
    await expect(page).toHaveURL(/\/board$/);
    await expect(page.locator('.lb-gate')).toHaveCount(0);
    await expect(page.locator('.lb-search input')).toBeEnabled();
    const unlockedCount = await page.locator('.lb-row:not(.lb-row--locked)').count();
    expect(unlockedCount).toBeGreaterThan(10);
  });
});
