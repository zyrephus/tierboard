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
    const skipKeycap = page.locator('button[data-keycap="skip"]');
    await expect(skipKeycap).toBeEnabled({ timeout: 5_000 });

    // Vote 2: pick the reigning champion again -> streak becomes 2-0 and source is 'gauntlet'
    await cards.nth(0).click();
    await expect(totalVotesNum).toHaveText((initialTotalVotes + 2).toLocaleString());
    expect(await page.evaluate(() => localStorage.getItem('tierboard:userVotes'))).toBe('2');
    await expect(page.locator('.meta-streak')).toContainText('2-0');
    expect(api.votes).toHaveLength(2);
    expect(api.votes[1].source).toBe('gauntlet');

    // Wait for cooldown, then skip -> clears gauntlet champion and draws a fresh pair
    await expect(skipKeycap).toBeEnabled({ timeout: 5_000 });
    await skipKeycap.click();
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

  test('renders 2 pre-queued stacked cards behind each side and promotes cleanly on pick and skip', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockTierboardApi(page);

    await page.goto('/');

    const activeButtons = page.locator('button.company-card');
    await expect(activeButtons).toHaveCount(2);

    // Verify 2 stacked preview cards behind both left and right sides
    const leftDepth1 = page.locator('[data-deck-side="left"][data-deck-slot="1"]');
    const leftDepth2 = page.locator('[data-deck-side="left"][data-deck-slot="2"]');
    const rightDepth1 = page.locator('[data-deck-side="right"][data-deck-slot="1"]');
    const rightDepth2 = page.locator('[data-deck-side="right"][data-deck-slot="2"]');
    const leftActive = page.locator('[data-deck-side="left"][data-deck-slot="0"]');
    const rightActive = page.locator('[data-deck-side="right"][data-deck-slot="0"]');

    await expect(leftDepth1).toHaveCount(1);
    await expect(leftDepth2).toHaveCount(1);
    await expect(rightDepth1).toHaveCount(1);
    await expect(rightDepth2).toHaveCount(1);

    // WebGL context budget strictly <= 2 canvases total (never 6!)
    const initialCanvasCount = await page.locator('canvas.cc-webgl-canvas').count();
    expect(initialCanvasCount).toBeLessThanOrEqual(2);

    // All 6 visible slots (2 active + 4 stacked previews) must be distinct companies
    const getVisibleIds = async () => {
      return Promise.all([
        leftActive.getAttribute('data-company-id'),
        rightActive.getAttribute('data-company-id'),
        leftDepth1.getAttribute('data-company-id'),
        leftDepth2.getAttribute('data-company-id'),
        rightDepth1.getAttribute('data-company-id'),
        rightDepth2.getAttribute('data-company-id'),
      ]);
    };

    const initialIds = await getVisibleIds();
    expect(initialIds.every(Boolean)).toBe(true);
    expect(new Set(initialIds).size).toBe(6);

    // Verify no horizontal overflow and no overlap with VS divider or company links
    const layoutMetrics = await page.evaluate(() => {
      const noHorizontalOverflow =
        document.documentElement.scrollWidth <= document.documentElement.clientWidth;
      const vs = document.querySelector('.versus')?.getBoundingClientRect();
      const leftSlots = Array.from(document.querySelectorAll('[data-deck-side="left"]')).map(el =>
        el.getBoundingClientRect(),
      );
      const rightSlots = Array.from(document.querySelectorAll('[data-deck-side="right"]')).map(el =>
        el.getBoundingClientRect(),
      );
      const links = Array.from(document.querySelectorAll('.company-link')).map(el =>
        el.getBoundingClientRect(),
      );

      const leftClearsVs = vs ? leftSlots.every(r => r.right <= vs.left + 2) : true;
      const rightClearsVs = vs ? rightSlots.every(r => r.left >= vs.right - 2) : true;
      const minLinkTop = links.length ? Math.min(...links.map(l => l.top)) : Infinity;
      const slotsClearLinks = [...leftSlots, ...rightSlots].every(r => r.bottom <= minLinkTop + 1);

      return { noHorizontalOverflow, leftClearsVs, rightClearsVs, slotsClearLinks };
    });
    expect(layoutMetrics.noHorizontalOverflow).toBe(true);
    expect(layoutMetrics.leftClearsVs).toBe(true);
    expect(layoutMetrics.rightClearsVs).toBe(true);
    expect(layoutMetrics.slotsClearLinks).toBe(true);

    const [initLeft0, , initLeft1, initLeft2, initRight1, initRight2] = initialIds;

    // Pick the left card -> left champion stays put (with its stack unchanged),
    // right slot-1 promotes to active right, right slot-2 shifts to slot-1, and slot-2 replenishes.
    await activeButtons.nth(0).click();
    await expect(rightActive).toHaveAttribute('data-company-id', initRight1!);
    await expect(leftActive).toHaveAttribute('data-company-id', initLeft0!);
    await expect(leftDepth1).toHaveAttribute('data-company-id', initLeft1!);
    await expect(leftDepth2).toHaveAttribute('data-company-id', initLeft2!);
    await expect(rightDepth1).toHaveAttribute('data-company-id', initRight2!);

    const afterPickIds = await getVisibleIds();
    expect(new Set(afterPickIds).size).toBe(6);
    expect(await page.locator('canvas.cc-webgl-canvas').count()).toBeLessThanOrEqual(2);

    // Wait for cooldown then click Skip -> both sides promote their top queued cards forward
    const skipKeycap = page.locator('button[data-keycap="skip"]');
    await expect(skipKeycap).toBeEnabled({ timeout: 5_000 });

    const preSkipLeft1 = await leftDepth1.getAttribute('data-company-id');
    const preSkipRight1 = await rightDepth1.getAttribute('data-company-id');
    await skipKeycap.click();

    await expect(leftActive).toHaveAttribute('data-company-id', preSkipLeft1!);
    await expect(rightActive).toHaveAttribute('data-company-id', preSkipRight1!);
    const afterSkipIds = await getVisibleIds();
    expect(new Set(afterSkipIds).size).toBe(6);
    expect(await page.locator('canvas.cc-webgl-canvas').count()).toBeLessThanOrEqual(2);
  });

  test('tactile blocky keycaps support pointer clicks, keyboard press states, and post-vote consensus readout', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const api = await mockTierboardApi(page);

    await page.goto('/');
    await expect(page.locator('button.company-card')).toHaveCount(2);

    const leftKeycap = page.locator('button[data-keycap="left"]');
    const skipKeycap = page.locator('button[data-keycap="skip"]');
    const rightKeycap = page.locator('button[data-keycap="right"]');
    const leftActive = page.locator('[data-deck-side="left"][data-deck-slot="0"]');
    const rightActive = page.locator('[data-deck-side="right"][data-deck-slot="0"]');

    await expect(leftKeycap).toBeVisible();
    await expect(skipKeycap).toBeVisible();
    await expect(rightKeycap).toBeVisible();
    await expect(leftKeycap).toBeEnabled();
    await expect(skipKeycap).toBeEnabled();
    await expect(rightKeycap).toBeEnabled();

    // Consensus readout must NEVER appear before voting
    await expect(page.locator('.vote-result .result-line')).toHaveCount(0);

    // Clicking the Left keycap picks the left card, locks keycaps during cooldown, and shows consensus %
    const leftIdBefore = await leftActive.getAttribute('data-company-id');
    const leftNameBefore = (await leftActive.locator('.card-name').textContent())?.trim() ?? '';
    await leftKeycap.click();

    await expect(leftKeycap).toBeDisabled();
    await expect(skipKeycap).toBeDisabled();
    await expect(rightKeycap).toBeDisabled();

    const resultLine = page.locator('.vote-result .result-line');
    await expect(resultLine).toBeVisible();
    await expect(resultLine).toContainText(leftNameBefore);
    await expect(resultLine.locator('.result-consensus')).toHaveText(/^\d+% consensus$/);
    await expect.poll(() => api.votes.length).toBe(1);
    expect(api.votes[0].winnerId).toBe(leftIdBefore);

    // Wait for cooldown to lift
    await expect(rightKeycap).toBeEnabled({ timeout: 5_000 });

    // Pressing ArrowRight visually depresses the Right keycap (data-pressed="true") and votes right
    const rightIdBefore = await rightActive.getAttribute('data-company-id');
    await page.keyboard.press('ArrowRight');
    await expect(rightKeycap).toHaveAttribute('data-pressed', 'true');
    await expect(rightKeycap).toHaveAttribute('data-pressed', 'false', { timeout: 2_000 });
    await expect.poll(() => api.votes.length).toBe(2);
    expect(api.votes[1].winnerId).toBe(rightIdBefore);

    // Wait for cooldown, then press Space to visually depress Skip and clear result readout
    await expect(skipKeycap).toBeEnabled({ timeout: 5_000 });
    const prevLeftId = await leftActive.getAttribute('data-company-id');
    await page.keyboard.press('Space');
    await expect(skipKeycap).toHaveAttribute('data-pressed', 'true');
    await expect(skipKeycap).toHaveAttribute('data-pressed', 'false', { timeout: 2_000 });
    await expect(page.locator('.vote-result .result-line')).toHaveCount(0);
    await expect(leftActive).not.toHaveAttribute('data-company-id', prevLeftId!);

    // Hotkeys must be ignored when focus is inside an editable element
    const votesBeforeInput = api.votes.length;
    await page.evaluate(() => {
      const input = document.createElement('input');
      input.id = 'test-hotkey-guard-input';
      document.body.appendChild(input);
      input.focus();
    });
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(200);
    expect(api.votes.length).toBe(votesBeforeInput);
    await page.evaluate(() => {
      document.getElementById('test-hotkey-guard-input')?.remove();
    });
  });

  test('deep-link /?company=stripe seeds Stripe on the left with 6 unique deck cards and clears query param', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockTierboardApi(page);

    await page.goto('/?company=stripe');

    const leftActive = page.locator('[data-deck-side="left"][data-deck-slot="0"]');
    const rightActive = page.locator('[data-deck-side="right"][data-deck-slot="0"]');
    const leftDepth1 = page.locator('[data-deck-side="left"][data-deck-slot="1"]');
    const leftDepth2 = page.locator('[data-deck-side="left"][data-deck-slot="2"]');
    const rightDepth1 = page.locator('[data-deck-side="right"][data-deck-slot="1"]');
    const rightDepth2 = page.locator('[data-deck-side="right"][data-deck-slot="2"]');

    await expect(leftActive).toHaveAttribute('data-company-id', 'stripe');
    await expect(leftActive.locator('.card-name')).toHaveText('Stripe');

    // Query parameter should be cleanly stripped via replaceState
    await expect.poll(() => new URL(page.url()).search).toBe('');

    // All 6 visible slots (2 active + 4 stacked previews) remain strictly unique
    const ids = await Promise.all([
      leftActive.getAttribute('data-company-id'),
      rightActive.getAttribute('data-company-id'),
      leftDepth1.getAttribute('data-company-id'),
      leftDepth2.getAttribute('data-company-id'),
      rightDepth1.getAttribute('data-company-id'),
      rightDepth2.getAttribute('data-company-id'),
    ]);
    expect(ids[0]).toBe('stripe');
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(6);

    // Pick Stripe via keycap and verify consensus readout reflects Bradley-Terry winProbability
    await page.locator('button[data-keycap="left"]').click();
    const resultLine = page.locator('.vote-result .result-line');
    await expect(resultLine).toContainText('Stripe');
    await expect(resultLine.locator('.result-consensus')).toHaveText(/^\d+% consensus$/);
  });
});
