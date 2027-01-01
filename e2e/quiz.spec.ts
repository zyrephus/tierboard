import { test, expect, type Page } from '@playwright/test';
import { MOCK_COMPANIES, mockTierboardApi } from './fixtures/mockApi';

const MOCK_BY_NAME = new Map(MOCK_COMPANIES.map(c => [c.name, c]));

async function readDisplayedPair(page: Page) {
  const leftName = (
    await page.locator('[data-testid="quiz-card-col-left"] .card-name').textContent()
  )?.trim() ?? '';
  const rightName = (
    await page.locator('[data-testid="quiz-card-col-right"] .card-name').textContent()
  )?.trim() ?? '';

  const left = MOCK_BY_NAME.get(leftName);
  const right = MOCK_BY_NAME.get(rightName);
  if (!left || !right) {
    throw new Error(`Unexpected mock company names: "${leftName}" vs "${rightName}"`);
  }
  return { left, right };
}

test.describe('Higher or Lower Tech Prestige Quiz (/quiz)', () => {
  test('full client-side quiz flow: unbiased round, streak progression, reveal, results, copy, PNG export, keyboard shortcuts, and same-sector mode', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const api = await mockTierboardApi(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/quiz', { waitUntil: 'domcontentloaded' });

    // Editorial header & prompt
    await expect(page.getByText('HIGHER OR LOWER')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Which company has higher community Aura?' }),
    ).toBeVisible();
    await expect(page.getByTestId('quiz-difficulty-pill')).toContainText('Easy');
    await expect(page.getByTestId('quiz-streak-stat')).toContainText('0');
    await expect(page.getByTestId('quiz-best-stat')).toContainText('0');

    // Pre-pick state: two unbiased collectible cards, NO reveal panels or tier emblems visible
    const leftCard = page.locator('[data-testid="quiz-card-col-left"] button.cc-card');
    const rightCard = page.locator('[data-testid="quiz-card-col-right"] button.cc-card');
    await expect(leftCard).toBeVisible();
    await expect(rightCard).toBeVisible();
    await expect(leftCard).toBeEnabled();
    await expect(rightCard).toBeEnabled();
    await expect(page.getByTestId('quiz-reveal-left')).toHaveCount(0);
    await expect(page.getByTestId('quiz-reveal-right')).toHaveCount(0);
    await expect(page.locator('.tier-emblem')).toHaveCount(0);

    // Round 1: pick the higher-Aura company by clicking its card
    const round1 = await readDisplayedPair(page);
    expect(round1.left.elo).not.toBe(round1.right.elo);
    const r1HigherSide = round1.left.elo > round1.right.elo ? 'left' : 'right';

    if (r1HigherSide === 'left') {
      await leftCard.click();
    } else {
      await rightCard.click();
    }

    // Post-pick reveal: cards freeze, reveal panels appear with rank, Aura, tier emblem, consensus %
    await expect(leftCard).toBeDisabled();
    await expect(rightCard).toBeDisabled();
    await expect(page.getByTestId('quiz-reveal-left')).toBeVisible();
    await expect(page.getByTestId('quiz-reveal-right')).toBeVisible();
    await expect(page.getByTestId('quiz-reveal-left')).toContainText('Aura');
    await expect(page.getByTestId('quiz-reveal-left')).toContainText('% consensus');
    await expect(page.getByTestId('quiz-reveal-right')).toContainText('Aura');
    await expect(page.locator('.tier-emblem')).toHaveCount(2);
    await expect(page.getByTestId('quiz-reveal-banner')).toContainText('✓ Correct');
    await expect(page.getByTestId('quiz-advance-btn')).toContainText('Next round →');
    await expect(page.getByTestId('quiz-streak-stat')).toContainText('1');
    await expect(page.getByTestId('quiz-best-stat')).toContainText('1');
    await expect(page.getByTestId('quiz-live-trail')).toContainText('✓');

    // Advance via Space keyboard shortcut
    await page.keyboard.press('Space');
    await expect(page.getByTestId('quiz-reveal-left')).toHaveCount(0);
    await expect(leftCard).toBeEnabled();

    // Round 2: pick the higher-Aura company via keyboard shortcut (ArrowLeft / ArrowRight)
    const round2 = await readDisplayedPair(page);
    const r2HigherKey = round2.left.elo > round2.right.elo ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.press(r2HigherKey);

    await expect(page.getByTestId('quiz-reveal-banner')).toContainText('✓ Correct');
    await expect(page.getByTestId('quiz-streak-stat')).toContainText('2');
    await expect(page.getByTestId('quiz-best-stat')).toContainText('2');

    // Advance via Enter keyboard shortcut -> Streak 2 enters Medium difficulty band
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('quiz-difficulty-pill')).toContainText('Medium');

    // Round 3: intentionally pick the LOWER-Aura company to end the run
    const round3 = await readDisplayedPair(page);
    const r3LowerKey = round3.left.elo < round3.right.elo ? '1' : '2';
    await page.keyboard.press(r3LowerKey);

    await expect(page.getByTestId('quiz-reveal-banner')).toContainText('✗ Miss');
    await expect(page.getByTestId('quiz-advance-btn')).toContainText('See results →');

    // Open results card
    await page.getByTestId('quiz-advance-btn').click();
    await expect(page.getByTestId('quiz-final-streak')).toHaveText('2');
    await expect(page.getByTestId('quiz-best-streak')).toContainText('2');
    await expect(page.getByTestId('quiz-title-badge')).toHaveText('Observer');
    await expect(page.getByTestId('quiz-result-trail')).toContainText('✓');
    await expect(page.getByTestId('quiz-result-trail')).toContainText('✗');

    // Verify compare and company links exist for the run-ending matchup
    const expectedCompareSlug = `${round3.left.id}-vs-${round3.right.id}`;
    await expect(page.locator(`a[href="/compare/${expectedCompareSlug}"]`)).toBeVisible();
    await expect(page.locator(`a[href="/company/${round3.left.id}"]`)).toBeVisible();
    await expect(page.locator(`a[href="/company/${round3.right.id}"]`)).toBeVisible();

    // Verify Copy Result button
    await page.getByRole('button', { name: 'Copy Result' }).click();
    await expect(page.getByRole('button', { name: /Copied Result/i })).toBeVisible();
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toContain('Streak 2');
    expect(clipboardText).toContain('Observer');
    expect(clipboardText).toContain('🟩🟩🟥');
    expect(clipboardText).toContain('tierboard.xyz/quiz');

    // Verify Download PNG button triggers a real PNG download via pure Canvas 2D
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('tierboard-quiz-streak-2.png');

    // Verify localStorage persistence
    const savedStats = await page.evaluate(() => {
      const raw = localStorage.getItem('tierboard:quizStats');
      return raw ? JSON.parse(raw) : null;
    });
    expect(savedStats).toMatchObject({
      bestStreak: 2,
      totalCorrect: 2,
      totalPlayed: 3,
      dailyBest: 2,
    });
    expect(savedStats.dailyDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Press R to play again -> resets streak to 0 while preserving Personal Best = 2
    await page.keyboard.press('r');
    await expect(page.getByTestId('quiz-streak-stat')).toContainText('0');
    await expect(page.getByTestId('quiz-best-stat')).toContainText('2');
    await expect(leftCard).toBeEnabled();

    // Toggle Same-Sector Hard Mode -> emitted pair shares >= 1 sector
    const toggle = page.getByTestId('quiz-same-sector-toggle');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    const sameSectorPair = await readDisplayedPair(page);
    const leftSectors = sameSectorPair.left.company_sectors.map(s => s.sector_id);
    const rightSectors = sameSectorPair.right.company_sectors.map(s => s.sector_id);
    expect(leftSectors.some(s => rightSectors.includes(s))).toBe(true);

    // Zero DB writes guaranteed
    expect(api.votes).toHaveLength(0);
    expect(api.suggestions).toHaveLength(0);
  });

  test('mobile viewport (390x844) renders cleanly with zero horizontal overflow across all phases', async ({
    page,
  }) => {
    await mockTierboardApi(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/quiz', { waitUntil: 'domcontentloaded' });

    const leftCard = page.locator('[data-testid="quiz-card-col-left"] button.cc-card');
    await expect(leftCard).toBeVisible();

    const assertNoOverflow = async (label: string) => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        dims.scrollWidth,
        `${label}: scrollWidth (${dims.scrollWidth}) exceeded innerWidth (${dims.innerWidth})`,
      ).toBeLessThanOrEqual(dims.innerWidth);
    };

    // Pre-pick mobile check
    await assertNoOverflow('mobile pre-pick');

    // Trigger miss to check reveal + results mobile layout
    const pair = await readDisplayedPair(page);
    const lowerSide = pair.left.elo < pair.right.elo ? 'left' : 'right';
    await page.locator(`[data-testid="quiz-card-col-${lowerSide}"] button.cc-card`).click();
    await expect(page.getByTestId('quiz-reveal-banner')).toBeVisible();
    await assertNoOverflow('mobile reveal');

    await page.getByTestId('quiz-advance-btn').click();
    await expect(page.getByTestId('quiz-final-streak')).toBeVisible();
    await assertNoOverflow('mobile results');
  });
});
