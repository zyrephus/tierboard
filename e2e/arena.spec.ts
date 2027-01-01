import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

const QUANT_NAMES = new Set(['Jane Street', 'Citadel', 'Hudson River Trading']);
const AI_NAMES = new Set(['OpenAI', 'Anthropic', 'NVIDIA', 'Google DeepMind']);

test.describe('Focused Sector & Tier Gauntlets (/arena & /arena/[mode])', () => {
  test('hub lists curated and sector modes, filters cleanly, and reflects local session stats', async ({ page }) => {
    await mockTierboardApi(page);

    await page.goto('/arena');

    await expect(page.getByRole('heading', { name: 'Sector & Tier Arenas' })).toBeVisible();
    const grid = page.getByTestId('arena-hub-grid');
    await expect(grid).toBeVisible();

    // Featured tab is active by default with 6 cards (3 curated + 3 flagship sectors)
    const featuredTab = page.getByRole('tab', { name: /Featured/i });
    const allSectorsTab = page.getByRole('tab', { name: /All Sectors/i });
    await expect(featuredTab).toHaveAttribute('aria-selected', 'true');
    await expect(grid.locator('a[data-arena-mode]')).toHaveCount(6);

    await expect(grid.locator('a[data-arena-mode="top-30"]')).toContainText('Top 30 Showdown');
    await expect(grid.locator('a[data-arena-mode="top-30"]')).toContainText('14 companies');
    await expect(grid.locator('a[data-arena-mode="s-tier"]')).toContainText('S-Tier Clash');
    await expect(grid.locator('a[data-arena-mode="startups"]')).toContainText('Startups & Early');
    await expect(grid.locator('a[data-arena-mode="quant"]')).toContainText('3 companies');

    // Top-3 preview logos render inside active cards
    await expect(grid.locator('a[data-arena-mode="top-30"] .logo')).toHaveCount(3);

    // Switch to All Sectors tab -> lists all 19 sector arenas
    await allSectorsTab.click();
    await expect(allSectorsTab).toHaveAttribute('aria-selected', 'true');
    await expect(grid.locator('a[data-arena-mode]')).toHaveCount(19);
    await expect(grid.locator('a[data-arena-mode="devtools"]')).toContainText('Dev Tools Arena');
    await expect(grid.locator('a[data-arena-mode="defense"]')).toContainText('1 company');

    // Enter Quant Arena
    await grid.locator('a[data-arena-mode="quant"]').click();
    await expect(page).toHaveURL(/\/arena\/quant$/);
    await expect(page.getByTestId('arena-room')).toBeVisible();
  });

  test('quant arena scopes matchups, runs gauntlet streak, keyboard shortcuts, copy link, and mode switching', async ({ page }) => {
    const api = await mockTierboardApi(page);

    await page.goto('/arena/quant');
    await expect(page.getByTestId('arena-room')).toBeVisible();

    const cards = page.locator('button.company-card');
    await expect(cards).toHaveCount(2);

    // Unbiased voting cards: showTier={false} means no tier emblems rendered
    await expect(cards.locator('.tier-emblem')).toHaveCount(0);

    const leftName = ((await cards.nth(0).locator('.card-name').textContent()) ?? '').trim();
    const rightName = ((await cards.nth(1).locator('.card-name').textContent()) ?? '').trim();
    expect(QUANT_NAMES.has(leftName)).toBe(true);
    expect(QUANT_NAMES.has(rightName)).toBe(true);
    expect(leftName).not.toBe(rightName);

    // Company page links appear underneath both cards
    await expect(page.getByRole('link', { name: `Go to ${leftName}'s page` })).toBeVisible();
    await expect(page.getByRole('link', { name: `Go to ${rightName}'s page` })).toBeVisible();

    // Copy arena link button provides confirmation feedback
    const copyBtn = page.getByRole('button', { name: /Copy arena link/i });
    await copyBtn.click();
    await expect(page.getByRole('button', { name: /Copied arena link/i })).toBeVisible();

    // Vote 1 via click on left card -> source 'random', streak 1-0, readout visible, localStorage updated
    await cards.nth(0).click();

    await expect(page.getByTestId('arena-readout')).toContainText(leftName);
    await expect(page.getByTestId('arena-readout')).toContainText('% expected');
    await expect(page.getByTestId('arena-streak')).toContainText('♛ 1-0');
    await expect(page.getByTestId('arena-streak')).toContainText(leftName);

    // Champion stays on the left slot while a Quant challenger enters on the right
    await expect(cards.nth(0).locator('.card-name')).toHaveText(leftName);
    const secondRightName = ((await cards.nth(1).locator('.card-name').textContent()) ?? '').trim();
    expect(QUANT_NAMES.has(secondRightName)).toBe(true);
    expect(secondRightName).not.toBe(leftName);

    expect(api.votes).toHaveLength(1);
    expect(api.votes[0].source).toBe('random');

    const storedAfterOne = await page.evaluate(() => {
      const raw = localStorage.getItem('tierboard:arenaStats');
      return raw ? JSON.parse(raw) : null;
    });
    expect(storedAfterOne?.quant).toEqual({ votes: 1, bestStreak: 1 });

    // Cooldown locks skip button until 2s elapses
    const skipBtn = page.getByTestId('arena-skip');
    await expect(skipBtn).toBeDisabled();
    await expect(skipBtn).toBeEnabled({ timeout: 5_000 });

    // Vote 2 via keyboard ('1') picks reigning champion -> streak 2-0, source 'gauntlet'
    await page.keyboard.press('1');
    await expect(page.getByTestId('arena-streak')).toContainText('♛ 2-0');
    expect(api.votes).toHaveLength(2);
    expect(api.votes[1].source).toBe('gauntlet');

    const storedAfterTwo = await page.evaluate(() => {
      const raw = localStorage.getItem('tierboard:arenaStats');
      return raw ? JSON.parse(raw) : null;
    });
    expect(storedAfterTwo?.quant).toEqual({ votes: 2, bestStreak: 2 });

    // Wait for cooldown then press 's' to skip -> clears streak & keeps pair inside Quant pool
    await expect(skipBtn).toBeEnabled({ timeout: 5_000 });
    await page.keyboard.press('s');
    await expect(page.getByTestId('arena-streak')).toHaveCount(0);

    const postSkipLeft = ((await cards.nth(0).locator('.card-name').textContent()) ?? '').trim();
    const postSkipRight = ((await cards.nth(1).locator('.card-name').textContent()) ?? '').trim();
    expect(QUANT_NAMES.has(postSkipLeft)).toBe(true);
    expect(QUANT_NAMES.has(postSkipRight)).toBe(true);
    expect(postSkipLeft).not.toBe(postSkipRight);

    // Switch arena via compact switcher chip to AI Lab
    await page.getByRole('navigation', { name: 'Switch arena mode' }).getByRole('link', { name: /AI Lab/i }).click();
    await expect(page).toHaveURL(/\/arena\/ai$/);
    await expect(page.getByTestId('arena-room')).toHaveAttribute('data-arena-mode', 'ai');

    const aiLeft = ((await cards.nth(0).locator('.card-name').textContent()) ?? '').trim();
    const aiRight = ((await cards.nth(1).locator('.card-name').textContent()) ?? '').trim();
    expect(AI_NAMES.has(aiLeft)).toBe(true);
    expect(AI_NAMES.has(aiRight)).toBe(true);
    expect(aiLeft).not.toBe(aiRight);

    // Return to /arena hub and verify session stats chip persisted
    await page.getByRole('link', { name: /← Arenas/i }).click();
    await expect(page).toHaveURL(/\/arena$/);
    const quantCard = page.locator('a[data-arena-mode="quant"]');
    await expect(quantCard).toContainText('2 votes');
    await expect(quantCard).toContainText('♛ 2 best');
  });

  test('renders crisp empty state for sparse pools and not-found fallback for unknown modes', async ({ page }) => {
    await mockTierboardApi(page);

    // Sparse pool: defense has only 1 company (Anduril) in mock data
    await page.goto('/arena/defense');
    const emptyState = page.getByTestId('arena-sparse-empty');
    await expect(emptyState).toBeVisible();
    await expect(emptyState).toContainText('Not enough contenders in Defense Arena yet');
    await expect(emptyState).toContainText('Anduril');
    await expect(emptyState.getByRole('link', { name: 'Browse all arenas' })).toHaveAttribute('href', '/arena');

    // Sparse pool: fintech has only 1 company (Stripe) in mock data
    await page.goto('/arena/fintech');
    await expect(page.getByTestId('arena-sparse-empty')).toBeVisible();
    await expect(page.getByTestId('arena-sparse-empty')).toContainText('Stripe');

    // Unknown arena mode
    await page.goto('/arena/not-a-real-mode');
    const notFound = page.getByTestId('arena-not-found');
    await expect(notFound).toBeVisible();
    await expect(notFound).toContainText('not-a-real-mode');
    await notFound.getByRole('link', { name: 'Back to all arenas' }).click();
    await expect(page).toHaveURL(/\/arena$/);
  });

  test('responsive layout on 390x844 mobile has zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockTierboardApi(page);

    await page.goto('/arena');
    await expect(page.getByTestId('arena-hub-grid')).toBeVisible();
    const hubOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(hubOverflow).toBeLessThanOrEqual(0);

    await page.goto('/arena/quant');
    await expect(page.getByTestId('arena-room')).toBeVisible();
    await expect(page.locator('button.company-card')).toHaveCount(2);
    const roomOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(roomOverflow).toBeLessThanOrEqual(0);
  });
});
