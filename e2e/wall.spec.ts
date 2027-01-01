import fs from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { mockTierboardApi, MOCK_COMPANIES } from './fixtures/mockApi';

test.describe('Tier Poster Wall (/wall)', () => {
  test('renders tier bands, spotlight lens, density toggles, SVG/PNG downloads, and URL reload sync on desktop', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => {
      consoleErrors.push(err.message);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.routeWebSocket('**/realtime/v1/websocket*', () => {});
    await mockTierboardApi(page);

    await page.goto('/wall');

    // Wait for ranked company tiles to hydrate
    const tiles = page.getByTestId('wall-tile');
    await expect(tiles.first()).toBeVisible();

    const rankedMockCount = MOCK_COMPANIES.filter(c => c.games > 0).length;
    const quantMockCount = MOCK_COMPANIES.filter(
      c => c.games > 0 && c.company_sectors.some(s => s.sector_id === 'quant'),
    ).length;

    // All 5 tier bands render with expected counts (14 mock companies all sit in S <= 20)
    await expect(page.getByTestId('tier-band-S')).toBeVisible();
    await expect(page.getByTestId('tier-band-A')).toBeVisible();
    await expect(page.getByTestId('tier-band-B')).toBeVisible();
    await expect(page.getByTestId('tier-band-C')).toBeVisible();
    await expect(page.getByTestId('tier-band-D')).toBeVisible();
    await expect(page.getByTestId('tier-count-S')).toHaveText(String(rankedMockCount));
    await expect(tiles).toHaveCount(rankedMockCount);

    // Switch to Quant + Spotlight mode
    await page.locator('#wall-sector-select').selectOption('quant');
    await page.getByRole('button', { name: 'Spotlight', exact: true }).click();

    const highlightedTiles = page.locator('[data-testid="wall-tile"][data-dimmed="false"]');
    const dimmedTiles = page.locator('[data-testid="wall-tile"][data-dimmed="true"]');

    await expect(highlightedTiles).toHaveCount(quantMockCount);
    await expect(dimmedTiles).toHaveCount(rankedMockCount - quantMockCount);
    await expect(page.locator('[data-company-id="jane-street"]')).toHaveAttribute('data-dimmed', 'false');
    await expect(page.locator('[data-company-id="citadel"]')).toHaveAttribute('data-dimmed', 'false');
    await expect(page.locator('[data-company-id="openai"]')).toHaveAttribute('data-dimmed', 'true');

    // Toggle Compact / Balanced density
    const screen = page.getByTestId('poster-wall-screen');
    await page.getByRole('button', { name: 'Compact', exact: true }).click();
    await expect(screen).toHaveAttribute('data-density', 'compact');

    await page.getByRole('button', { name: 'Balanced', exact: true }).click();
    await expect(screen).toHaveAttribute('data-density', 'balanced');

    // Switch back to Compact so we can verify URL query param restore on reload
    await page.getByRole('button', { name: 'Compact', exact: true }).click();
    await expect(page).toHaveURL(/sector=quant/);
    await expect(page).toHaveURL(/density=compact/);

    // Download SVG and inspect exact XML bounds
    const [svgDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download SVG/i }).click(),
    ]);
    expect(svgDownload.suggestedFilename()).toMatch(/\.svg$/);
    const svgPath = await svgDownload.path();
    expect(svgPath).toBeTruthy();
    const svgText = await fs.readFile(svgPath!, 'utf8');
    expect(svgText.startsWith('<svg')).toBe(true);
    expect(svgText.endsWith('</svg>')).toBe(true);
    expect(svgText).not.toContain('oklch(');

    // Download PNG (2x) and verify non-empty PNG payload
    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download PNG/i }).click(),
    ]);
    expect(pngDownload.suggestedFilename()).toMatch(/\.png$/);
    const pngPath = await pngDownload.path();
    expect(pngPath).toBeTruthy();
    const pngBytes = await fs.readFile(pngPath!);
    expect(pngBytes.byteLength).toBeGreaterThan(1000);
    // PNG magic header: 89 50 4E 47 0D 0A 1A 0A
    expect(pngBytes.subarray(0, 4).toString('hex')).toBe('89504e47');

    // Reload and verify URL query params restore state cleanly
    await page.reload();
    await expect(tiles.first()).toBeVisible();
    await expect(page.locator('#wall-sector-select')).toHaveValue('quant');
    await expect(screen).toHaveAttribute('data-density', 'compact');
    await expect(screen).toHaveAttribute('data-mode', 'spotlight');
    await expect(page.locator('[data-company-id="jane-street"]')).toHaveAttribute('data-dimmed', 'false');
    await expect(page.locator('[data-company-id="openai"]')).toHaveAttribute('data-dimmed', 'true');

    expect(consoleErrors).toEqual([]);
  });

  test('wraps toolbar cleanly with zero horizontal page overflow on mobile (390×844)', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => {
      consoleErrors.push(err.message);
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.routeWebSocket('**/realtime/v1/websocket*', () => {});
    await mockTierboardApi(page);

    await page.goto('/wall');
    await expect(page.getByTestId('wall-tile').first()).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      bodyScrollWidth: document.body.scrollWidth,
    }));

    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    expect(consoleErrors).toEqual([]);
  });
});
