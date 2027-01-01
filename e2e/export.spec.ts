import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { mockTierboardApi, MOCK_COMPANIES } from './fixtures/mockApi';

const CAPTURE_SCREENSHOTS = process.env.CAPTURE_EXPORT_SCREENSHOTS === '1';
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'tmp-pr-export-screenshots');

function ensureScreenshotDir() {
  if (CAPTURE_SCREENSHOTS) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }
}

test.describe('Dataset Export Studio (/export)', () => {
  test('desktop: filters, column toggles, Aura sorting, copy, CSV/JSON downloads, and URL permalink reload', async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => {
      consoleErrors.push(err.message);
    });

    await page.routeWebSocket('**/realtime/v1/websocket*', ws => {
      // Keep mock Supabase realtime socket quiescent so it does not emit DNS console errors.
      ws.onMessage(() => {});
    });
    await mockTierboardApi(page);
    await page.goto('/export');

    const table = page.getByTestId('export-preview-table');
    const bodyRows = table.locator('tbody tr[data-company-id]');
    await expect(bodyRows.first()).toBeVisible();

    const expectedTotal = MOCK_COMPANIES.length;
    await expect(bodyRows).toHaveCount(expectedTotal);
    await expect(page.getByTestId('export-row-count')).toHaveText(String(expectedTotal));

    if (CAPTURE_SCREENSHOTS) {
      ensureScreenshotDir();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'pr22-export-desktop.png'),
        fullPage: false,
      });
    }

    // 1. Filter by Tier S + AI Lab sector
    const tierSBtn = page.getByRole('button', { name: 'Tier S' });
    await tierSBtn.click();
    await expect(tierSBtn).toHaveAttribute('aria-pressed', 'true');

    const aiSectorBtn = page.locator('button[data-sector-id="ai"]');
    await aiSectorBtn.click();
    await expect(aiSectorBtn).toHaveAttribute('aria-pressed', 'true');

    // Mock dataset has 4 Tier S AI Lab companies: OpenAI, Anthropic, NVIDIA, Google DeepMind
    await expect(bodyRows).toHaveCount(4);
    await expect(page.getByTestId('export-row-count')).toHaveText('4');

    // 2. Toggle HQ column chip off, then Founded on, and confirm preview header updates
    const hqColChip = page.locator('button[data-col-id="hqCity"]');
    await expect(hqColChip).toHaveAttribute('aria-pressed', 'true');
    await hqColChip.click();
    await expect(hqColChip).toHaveAttribute('aria-pressed', 'false');

    const headersAfterOff = await table.locator('thead th button span:first-child').allTextContents();
    expect(headersAfterOff).not.toContain('HQ');

    const foundedColChip = page.locator('button[data-col-id="foundedYear"]');
    await expect(foundedColChip).toHaveAttribute('aria-pressed', 'false');
    await foundedColChip.click();
    await expect(foundedColChip).toHaveAttribute('aria-pressed', 'true');

    const headersAfterOn = await table.locator('thead th button span:first-child').allTextContents();
    expect(headersAfterOn).toContain('Founded');

    // Re-toggle HQ back on and verify restoration, then turn off Sectors for a crisp custom slice
    await hqColChip.click();
    await expect(hqColChip).toHaveAttribute('aria-pressed', 'true');
    await expect(table.locator('thead th button[data-sort-col="hqCity"]')).toBeVisible();

    const sectorsColChip = page.locator('button[data-col-id="sectors"]');
    await sectorsColChip.click();
    await expect(sectorsColChip).toHaveAttribute('aria-pressed', 'false');

    const activeHeaders = await table.locator('thead th button span:first-child').allTextContents();
    expect(activeHeaders).toEqual(['Rank', 'Tier', 'Company', 'Aura', '24h', 'Stage', 'HQ', 'Founded']);

    // 3. Sort by Aura asc, then desc
    const auraSortBtn = table.locator('thead button[data-sort-col="elo"]');
    await expect(auraSortBtn.locator('span:last-child')).toHaveText('↓');
    await expect(bodyRows.first()).toHaveAttribute('data-company-id', 'openai');

    // Click once -> asc
    await auraSortBtn.click();
    await expect(auraSortBtn.locator('span:last-child')).toHaveText('↑');
    await expect(bodyRows.first()).toHaveAttribute('data-company-id', 'deepmind');
    await expect(bodyRows.last()).toHaveAttribute('data-company-id', 'openai');

    if (CAPTURE_SCREENSHOTS) {
      ensureScreenshotDir();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'pr22-export-filtered.png'),
        fullPage: false,
      });
    }

    // Click again -> desc
    await auraSortBtn.click();
    await expect(auraSortBtn.locator('span:last-child')).toHaveText('↓');
    await expect(bodyRows.first()).toHaveAttribute('data-company-id', 'openai');
    await expect(bodyRows.last()).toHaveAttribute('data-company-id', 'deepmind');

    // 4. Click Copy Markdown and assert Copied state
    const copyMdBtn = page.getByRole('button', { name: 'Copy Markdown' });
    await copyMdBtn.click();
    await expect(page.getByRole('button', { name: /Copied/ })).toBeVisible();

    // 5. Trigger CSV download and verify header + row count
    const csvDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download CSV' }).click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toMatch(/^tierboard-export-\d{4}-\d{2}-\d{2}\.csv$/);
    const csvPath = await csvDownload.path();
    expect(csvPath).toBeTruthy();
    const csvText = fs.readFileSync(csvPath!, 'utf8');
    const csvLines = csvText.split(/\r?\n/).filter(Boolean);
    expect(csvLines[0]).toBe('Rank,Tier,Company,Aura,24h,Stage,HQ,Founded');
    expect(csvLines.length - 1).toBe(4);

    // 6. Trigger JSON download and verify array length + exact keys
    const jsonDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download JSON' }).click();
    const jsonDownload = await jsonDownloadPromise;
    expect(jsonDownload.suggestedFilename()).toMatch(/^tierboard-export-\d{4}-\d{2}-\d{2}\.json$/);
    const jsonPath = await jsonDownload.path();
    expect(jsonPath).toBeTruthy();
    const parsedJson = JSON.parse(fs.readFileSync(jsonPath!, 'utf8')) as Record<string, unknown>[];
    expect(Array.isArray(parsedJson)).toBe(true);
    expect(parsedJson).toHaveLength(4);
    expect(Object.keys(parsedJson[0])).toEqual([
      'rank',
      'tier',
      'name',
      'elo',
      'delta24h',
      'stage',
      'hqCity',
      'foundedYear',
    ]);
    expect(parsedJson[0].name).toBe('OpenAI');

    // 7. Reload with URL query params and verify exact filter/column/sort restoration
    const permalinkUrl = page.url();
    expect(permalinkUrl).toContain('tier=S');
    expect(permalinkUrl).toContain('sector=ai');
    expect(permalinkUrl).toContain('cols=');

    await page.reload();
    await expect(bodyRows).toHaveCount(4);
    await expect(page.getByTestId('export-row-count')).toHaveText('4');
    await expect(page.getByRole('button', { name: 'Tier S' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('button[data-sector-id="ai"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('button[data-col-id="foundedYear"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('button[data-col-id="sectors"]')).toHaveAttribute('aria-pressed', 'false');
    const restoredHeaders = await table.locator('thead th button span:first-child').allTextContents();
    expect(restoredHeaders).toEqual(['Rank', 'Tier', 'Company', 'Aura', '24h', 'Stage', 'HQ', 'Founded']);

    expect(consoleErrors).toEqual([]);
  });

  test('mobile (390x844): wraps controls cleanly, scrolls preview inside bordered container, zero page overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const consoleErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => {
      consoleErrors.push(err.message);
    });

    await page.routeWebSocket('**/realtime/v1/websocket*', ws => {
      // Keep mock Supabase realtime socket quiescent so it does not emit DNS console errors.
      ws.onMessage(() => {});
    });
    await mockTierboardApi(page);
    await page.goto('/export');

    const table = page.getByTestId('export-preview-table');
    await expect(table.locator('tbody tr[data-company-id]').first()).toBeVisible();

    // Verify zero page-level horizontal overflow
    const pageOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(pageOverflow.scrollWidth).toBeLessThanOrEqual(pageOverflow.innerWidth);

    // Verify table scrolls inside its own bordered container
    const tableScroll = page.getByTestId('export-table-scroll');
    const scrollMetrics = await tableScroll.evaluate(el => {
      const style = getComputedStyle(el);
      return {
        overflowX: style.overflowX,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      };
    });
    expect(scrollMetrics.overflowX).toBe('auto');
    expect(scrollMetrics.scrollWidth).toBeGreaterThan(scrollMetrics.clientWidth);

    if (CAPTURE_SCREENSHOTS) {
      ensureScreenshotDir();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'pr22-export-mobile.png'),
        fullPage: true,
      });
    }

    expect(consoleErrors).toEqual([]);
  });
});
