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

    // "Your votes" UI counter is removed; Total Votes is visible and animates to the loaded total
    await expect(page.locator('.meta-stat', { hasText: 'your votes' })).toHaveCount(0);
    const totalVotesStat = page.locator('.meta-stat', { hasText: 'total votes' });
    const totalVotesNum = totalVotesStat.locator('.meta-num');
    await expect(totalVotesNum).toBeVisible();

    // Wait for the initial count-up animation (~700ms) to settle before reading the baseline
    let prevText = '';
    let initialTotalVotes = 0;
    await expect.poll(async () => {
      const text = ((await totalVotesNum.textContent()) ?? '').trim();
      const parsed = Number(text.replace(/,/g, ''));
      const stable = parsed > 0 && text === prevText;
      prevText = text;
      if (stable) initialTotalVotes = parsed;
      return stable;
    }, { intervals: [200], timeout: 5_000 }).toBe(true);

    const totalVotesBoxBefore = await totalVotesStat.boundingBox();
    expect(totalVotesBoxBefore).not.toBeNull();

    // Capture the left company name and vote for it
    const firstWinnerName = (await cards.nth(0).locator('.card-name').textContent())?.trim() ?? '';
    expect(firstWinnerName.length).toBeGreaterThan(0);

    await cards.nth(0).click();

    // Vote 1: total votes increment, localStorage userVotes tracks behind the scenes, and winner becomes reigning champion (1-0)
    await expect(totalVotesNum).toHaveText((initialTotalVotes + 1).toLocaleString());
    expect(await page.evaluate(() => localStorage.getItem('tierboard:userVotes'))).toBe('1');
    await expect(page.locator('.vote-result .result-line')).toContainText(firstWinnerName);
    await expect(page.locator('.meta-streak')).toContainText('1-0');
    await expect(page.locator('.meta-streak')).toContainText(`${firstWinnerName} reigning`);
    await expect(cards.nth(0).locator('.card-name')).toHaveText(firstWinnerName);

    // Streak badge must appear strictly to the left of Total Votes without shifting Total Votes horizontally
    const streakBox = await page.locator('.meta-streak').boundingBox();
    const totalVotesBoxAfter = await totalVotesStat.boundingBox();
    expect(streakBox).not.toBeNull();
    expect(totalVotesBoxAfter).not.toBeNull();
    expect(streakBox!.x + streakBox!.width).toBeLessThan(totalVotesBoxAfter!.x);
    const rightBefore = totalVotesBoxBefore!.x + totalVotesBoxBefore!.width;
    const rightAfter = totalVotesBoxAfter!.x + totalVotesBoxAfter!.width;
    expect(Math.abs(rightAfter - rightBefore)).toBeLessThanOrEqual(1);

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
    await expect(totalVotesNum).toHaveText((initialTotalVotes + 2).toLocaleString());
    expect(await page.evaluate(() => localStorage.getItem('tierboard:userVotes'))).toBe('2');
    await expect(page.locator('.meta-streak')).toContainText('2-0');
    expect(api.votes).toHaveLength(2);
    expect(api.votes[1].source).toBe('gauntlet');

    // Wait for cooldown, then skip -> clears gauntlet champion and draws a fresh pair
    await expect(skipHint).toHaveCSS('cursor', 'pointer', { timeout: 5_000 });
    await skipHint.click();
    await expect(page.locator('.meta-streak')).toHaveCount(0);

    // Vote 3: pick the right-hand card -> reaches 3 votes (unlock threshold for full leaderboard)
    await cards.nth(1).click();
    await expect(totalVotesNum).toHaveText((initialTotalVotes + 3).toLocaleString());
    expect(await page.evaluate(() => localStorage.getItem('tierboard:userVotes'))).toBe('3');
    expect(api.votes).toHaveLength(3);

    // Navigate to the Board tab and verify Total Votes is shown and the 3-vote gate is unlocked
    await page.getByRole('link', { name: /Board/i }).click();
    await expect(page).toHaveURL(/\/board$/);
    await expect(page.locator('.lb-results-count')).toContainText(`${(initialTotalVotes + 3).toLocaleString()} total votes`);
    await expect(page.locator('.lb-gate')).toHaveCount(0);
    await expect(page.locator('.lb-search input')).toBeEnabled();
    const unlockedCount = await page.locator('.lb-row:not(.lb-row--locked)').count();
    expect(unlockedCount).toBeGreaterThan(10);
  });

  test('total votes only rolls up from 0 on first load, not on reload or route switch', async ({ page }) => {
    await mockTierboardApi(page);

    await page.goto('/');
    const totalVotesNum = page.locator('.meta-stat', { hasText: 'total votes' }).locator('.meta-num');
    await expect(totalVotesNum).toBeVisible();

    // Wait for first-load count-up to settle
    let prevText = '';
    let initialTotalVotes = 0;
    await expect.poll(async () => {
      const text = ((await totalVotesNum.textContent()) ?? '').trim();
      const parsed = Number(text.replace(/,/g, ''));
      const stable = parsed > 0 && text === prevText;
      prevText = text;
      if (stable) initialTotalVotes = parsed;
      return stable;
    }, { intervals: [200], timeout: 5_000 }).toBe(true);

    expect(await page.evaluate(() => localStorage.getItem('tierboard:totalVotesSeen'))).toBe('1');

    // Reloading should jump directly to the full total without restarting from 0
    await page.reload();
    await expect(totalVotesNum).toBeVisible();
    const afterReload = Number(((await totalVotesNum.textContent()) ?? '0').replace(/,/g, ''));
    expect(afterReload).toBe(initialTotalVotes);

    // Switching / -> /board -> / should keep the full total immediately
    await page.getByRole('link', { name: /Board/i }).click();
    await expect(page).toHaveURL(/\/board$/);
    await expect(page.locator('.lb-results-count strong')).toHaveText(initialTotalVotes.toLocaleString());

    await page.getByRole('link', { name: /Vote/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(totalVotesNum).toHaveText(initialTotalVotes.toLocaleString());

    // Incremental vote still updates the counter cleanly
    await page.locator('button.company-card').nth(0).click();
    await expect(totalVotesNum).toHaveText((initialTotalVotes + 1).toLocaleString());
  });
});
