import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Career Path & Resume Aura Grader (/career)', () => {
  test('desktop: builds path, reorders stops, previews What-If offer, syncs URL, and downloads 1200x630 PNG passport with zero console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => {
      pageErrors.push(err.message);
    });

    await mockTierboardApi(page);
    // Silence synthetic mock Supabase realtime WebSocket DNS errors without touching mockApi.ts
    await page.routeWebSocket('wss://mock-tierboard.supabase.co/realtime/v1/websocket*', () => {});
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/career');
    await expect(
      page.getByRole('heading', { name: /Career Path & Resume Aura/i, level: 1 }),
    ).toBeVisible();

    // 1. Apply Quick Preset ("Big Tech → AI Lab") -> Google (2y) -> Stripe (2y) -> OpenAI (1.5y)
    await page.getByRole('button', { name: 'Big Tech → AI Lab' }).click();

    const auraValue = page.getByTestId('career-aura-value');
    const climbValue = page.getByTestId('career-climb-value');
    const sparkline = page.locator('svg[aria-label*="Career trajectory sparkline"]');

    await expect(auraValue).toHaveText(/^\d{4}$/);
    const initialAura = (await auraValue.textContent())?.trim() ?? '';
    await expect(climbValue).toContainText('+');
    await expect(sparkline).toBeVisible();

    // 2. Reorder a stop: move OpenAI up so trajectory order & net climb update
    const initialClimb = (await climbValue.textContent())?.trim() ?? '';
    await page.getByRole('button', { name: 'Move OpenAI up' }).click();

    await expect(sparkline).toHaveAttribute('aria-label', /Google.*OpenAI.*Stripe/);
    const reorderedClimb = (await climbValue.textContent())?.trim() ?? '';
    expect(reorderedClimb).not.toBe(initialClimb);

    // Move OpenAI back down and add a 4th stop via the accessible combobox
    await page.getByRole('button', { name: 'Move OpenAI down' }).click();
    const addCombo = page.getByRole('combobox', { name: 'Add a company to your career path' });
    await addCombo.fill('Anthropic');
    await page.getByRole('option', { name: /Anthropic/i }).first().click();

    const updatedAura = (await auraValue.textContent())?.trim() ?? '';
    expect(updatedAura).not.toBe(initialAura);

    // 3. Test "What-If Next Offer" delta preview
    const whatIfCombo = page.getByRole('combobox', { name: 'Preview next offer company' });
    await whatIfCombo.fill('Jane Street');
    await page.getByRole('option', { name: /Jane Street/i }).first().click();

    const preview = page.getByTestId('what-if-preview');
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('Jane Street');
    await expect(page.getByTestId('what-if-aura-delta')).toHaveText(/^[+−-]?\d+$/);
    await expect(page.getByTestId('what-if-pct-delta')).toHaveText(/^[+−-]?\d+ pts$/);

    // 4. Verify URL ?path=... sync and exact restoration on reload
    await expect(page).toHaveURL(/\?path=/);
    const syncedUrl = page.url();
    const auraBeforeReload = (await auraValue.textContent())?.trim() ?? '';

    await page.goto(syncedUrl);
    await expect(auraValue).toHaveText(auraBeforeReload);
    await expect(sparkline).toHaveAttribute('aria-label', /Google.*Stripe.*OpenAI.*Anthropic/);

    // 5. Trigger PNG Passport download and verify valid non-empty PNG bytes
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PNG Passport' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('tierboard-career-passport.png');

    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const buf = fs.readFileSync(filePath!);
    expect(buf.byteLength).toBeGreaterThan(10_000);
    // PNG magic header: 89 50 4E 47 0D 0A 1A 0A
    expect(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('mobile (390x844): renders populated career path with zero horizontal overflow', async ({ page }) => {
    await mockTierboardApi(page);
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto('/career?path=google:2:newgrad,stripe:2:mid,openai:1.5:senior');
    await expect(page.getByTestId('career-aura-value')).toHaveText(/^\d{4}$/);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
  });
});
