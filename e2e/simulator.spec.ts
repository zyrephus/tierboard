import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Interactive Bradley-Terry & Recency Simulator (/simulator)', () => {
  test('desktop (1280x800): verifies all 4 labs, URL sync, and zero console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => {
      consoleErrors.push(err.message);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.routeWebSocket(/mock-tierboard\.supabase\.co/, () => {});
    await mockTierboardApi(page);

    await page.goto('/simulator');
    await expect(page.getByRole('heading', { name: 'Interactive Ranking Simulator', level: 1 })).toBeVisible();

    // 01: Switch preset to Rock-Paper-Scissors Cycle -> near-equal Auras + convergence SVG
    const cycleBtn = page.locator('button[data-preset="cycle"]');
    await expect(cycleBtn).toBeVisible();
    await cycleBtn.click();
    await expect(cycleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/preset=cycle/);

    const spreadText = await page.getByTestId('bt-aura-spread').textContent();
    const spreadVal = Number.parseFloat(spreadText ?? '999');
    expect(spreadVal).toBeLessThan(1);

    const convergenceSvg = page.getByTestId('bt-convergence-svg');
    await expect(convergenceSvg).toBeVisible();

    // 02: Click Shuffle 20× -> BT drift displays 0.00 while Elo drift > 0
    const shuffleBtn = page.getByTestId('shuffle-20-btn');
    await expect(shuffleBtn).toBeVisible();
    await shuffleBtn.click();
    await expect(page.getByTestId('order-proof-seed')).toContainText('Run #2');

    await expect(page.getByTestId('bt-max-drift')).toHaveText('0.00');
    const eloDriftText = await page.getByTestId('elo-max-drift').textContent();
    const eloDriftVal = Number.parseFloat(eloDriftText ?? '0');
    expect(eloDriftVal).toBeGreaterThan(0);

    // 03: Set age slider to 30 -> effective weight reads 0.500
    const slider = page.getByTestId('recency-age-slider');
    await expect(slider).toBeVisible();
    await slider.fill('30');
    await expect(page.getByTestId('recency-weight-readout')).toHaveText('0.500');
    await expect(page.getByTestId('recency-curve-svg')).toBeVisible();

    // 04: Select two live companies in Odds Calculator -> percentages sum to 100%
    const selectA = page.getByTestId('odds-select-a');
    const selectB = page.getByTestId('odds-select-b');
    await expect(selectA).toBeVisible();
    await expect(selectB).toBeVisible();

    await selectA.selectOption('anthropic');
    await selectB.selectOption('stripe');
    await expect(page).toHaveURL(/a=anthropic/);
    await expect(page).toHaveURL(/b=stripe/);

    const pctAText = await page.getByTestId('odds-pct-a').textContent();
    const pctBText = await page.getByTestId('odds-pct-b').textContent();
    const pctA = Number.parseFloat((pctAText ?? '0').replace('%', ''));
    const pctB = Number.parseFloat((pctBText ?? '0').replace('%', ''));
    expect(Math.abs(pctA + pctB - 100)).toBeLessThan(0.05);
    expect(pctA).toBeGreaterThan(50);

    // Zero console/page errors
    expect(consoleErrors).toEqual([]);
  });

  test('mobile (390x844): 4 panels stack cleanly, matrix scrolls inside container, zero page overflow', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => {
      consoleErrors.push(err.message);
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.routeWebSocket(/mock-tierboard\.supabase\.co/, () => {});
    await mockTierboardApi(page);

    await page.goto('/simulator?preset=upset&a=openai&b=stripe');
    await expect(page.getByRole('heading', { name: 'Interactive Ranking Simulator', level: 1 })).toBeVisible();

    // All 4 section headings visible
    await expect(page.getByRole('heading', { name: 'Live Bradley-Terry MM Solver' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Order-Independence Proof' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '30-Day Recency Decay Explorer' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Live Matchup Odds Calculator' })).toBeVisible();

    // Wait for live companies to load in Section 04
    await expect(page.getByTestId('odds-select-a')).toBeVisible();

    // Matrix container handles horizontal scroll internally
    const matrixMetrics = await page.getByTestId('bt-matrix-scroll').evaluate(el => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflowX: window.getComputedStyle(el).overflowX,
    }));
    expect(matrixMetrics.overflowX).toBe('auto');
    expect(matrixMetrics.scrollWidth).toBeGreaterThan(matrixMetrics.clientWidth);

    // Zero page-level horizontal overflow
    const pageOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(pageOverflow.scrollWidth).toBeLessThanOrEqual(pageOverflow.innerWidth);

    expect(consoleErrors).toEqual([]);
  });
});
