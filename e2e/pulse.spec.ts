import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Prestige Pulse / Market Movers Digest (/pulse)', () => {
  test('renders masthead, wire headline, movers, battles, divided table, sector heat, and copy digest', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await mockTierboardApi(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/pulse');

    // Masthead & headline
    await expect(page.getByText('PRESTIGE PULSE')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Market Movers Digest', level: 1 })).toBeVisible();
    await expect(page.getByTestId('pulse-indexed-count')).toHaveText('14');
    await expect(page.getByTestId('pulse-headline')).toContainText('Anthropic leads 24h momentum');

    // Top Risers & Top Fallers
    const risers = page.getByTestId('pulse-risers');
    const fallers = page.getByTestId('pulse-fallers');
    await expect(risers).toContainText('Anthropic');
    await expect(risers).toContainText('OpenAI');
    await expect(fallers).toContainText('Meta');
    await expect(fallers).toContainText('Citadel');

    // Sector Heat ticker
    const sectorHeat = page.getByLabel('Sector Heat');
    await expect(sectorHeat).toContainText('Surging');
    await expect(sectorHeat).toContainText('Cooling');
    await expect(sectorHeat).toContainText('Big Tech');

    // Neck-and-Neck Battles & compare link
    const battles = page.getByTestId('pulse-battles');
    await expect(battles).toContainText('OpenAI');
    await expect(battles).toContainText('Anthropic');
    await expect(battles.locator('a[href="/compare/openai-vs-anthropic"]').first()).toBeVisible();

    // Most Divided Opinions
    const divided = page.getByTestId('pulse-divided');
    await expect(divided).toContainText('Google');
    await expect(divided).toContainText('Meta');

    // Calibrating / Newest Entrants
    const calibrating = page.getByTestId('pulse-calibrating');
    await expect(calibrating).toContainText('Linear');

    // Copy digest interaction
    const copyBtn = page.getByRole('button', { name: 'Copy digest' });
    await copyBtn.click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();

    // Company link navigation works
    await risers.locator('a[href="/company/anthropic"]').first().click();
    await expect(page).toHaveURL(/\/company\/anthropic$/);
  });

  test('renders cleanly at 390x844 mobile viewport with zero horizontal overflow', async ({
    page,
  }) => {
    await mockTierboardApi(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/pulse');

    await expect(page.getByRole('heading', { name: 'Market Movers Digest', level: 1 })).toBeVisible();
    await expect(page.getByTestId('pulse-risers')).toBeVisible();
    await expect(page.getByTestId('pulse-battles')).toBeVisible();

    const overflow = await page.evaluate(() => {
      const main = document.querySelector('main');
      return {
        pulseWidth: main ? Math.round(main.scrollWidth) : 0,
        viewportWidth: window.innerWidth,
      };
    });
    expect(overflow.pulseWidth).toBeLessThanOrEqual(overflow.viewportWidth);
  });
});
