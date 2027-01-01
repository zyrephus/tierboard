import { test, expect } from '@playwright/test';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Embeddable Live SVG Prestige Badges', () => {
  test('GET /api/badge/[id] returns crisp SVG with security and cache headers', async ({ request }) => {
    const invalidRes = await request.get('/api/badge/INVALID%20ID!');
    expect(invalidRes.status()).toBe(404);
    expect(invalidRes.headers()['content-type']).toBe('image/svg+xml; charset=utf-8');
    expect(invalidRes.headers()['cache-control']).toBe(
      'public, s-maxage=3600, stale-while-revalidate=86400',
    );
    expect(invalidRes.headers()['x-content-type-options']).toBe('nosniff');
    const invalidSvg = await invalidRes.text();
    expect(invalidSvg).toContain('<svg ');
    expect(invalidSvg).toContain('TierBoard');
    expect(invalidSvg).toContain('not found');
    expect(invalidSvg).not.toContain('oklch(');

    const validRes = await request.get('/api/badge/openai?style=flat&theme=dark&delta=1');
    expect([200, 404]).toContain(validRes.status());
    expect(validRes.headers()['content-type']).toBe('image/svg+xml; charset=utf-8');
    expect(validRes.headers()['x-content-type-options']).toBe('nosniff');
    const validSvg = await validRes.text();
    expect(validSvg).toContain('<svg ');
    expect(validSvg).not.toContain('oklch(');
  });

  test('/badges configurator updates live previews, snippets, and copy state', async ({ page }) => {
    await mockTierboardApi(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/badges');

    await expect(page.getByRole('heading', { name: 'Embeddable Prestige Badges' })).toBeVisible();
    await expect(page.getByTestId('preview-frame-light')).toBeVisible();
    await expect(page.getByTestId('preview-frame-dark')).toBeVisible();

    // Default company should load (OpenAI #1 in mock data)
    await expect(page.getByTestId('snippet-url')).toContainText('/api/badge/openai');

    // Search and switch company to Stripe
    await page.getByRole('textbox', { name: 'Company' }).fill('Stripe');
    await page.getByRole('option', { name: /Stripe/ }).click();
    await expect(page.getByTestId('snippet-url')).toContainText('/api/badge/stripe');
    await expect(page.getByTestId('snippet-markdown')).toContainText('[![Stripe on TierBoard]');

    // Toggle Flat style, Dark theme, Rank metric, and 24h Delta
    await page.getByRole('button', { name: 'Flat' }).click();
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.getByRole('button', { name: 'Rank' }).click();
    await page.getByRole('button', { name: 'Show 24h' }).click();

    await expect(page.getByTestId('snippet-url')).toContainText(
      '/api/badge/stripe?style=flat&theme=dark&show=rank&delta=1',
    );
    await expect(page.getByTestId('snippet-html')).toContainText('<img src="https://tierboard.xyz/api/badge/stripe?style=flat&amp;theme=dark&amp;show=rank&amp;delta=1"');

    // Both preview frames render valid SVG data URIs without oklch()
    const lightSrc = await page.getByTestId('preview-frame-light').locator('img').getAttribute('src');
    const darkSrc = await page.getByTestId('preview-frame-dark').locator('img').getAttribute('src');
    expect(lightSrc).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(darkSrc).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(decodeURIComponent(lightSrc ?? '')).not.toContain('oklch(');

    // 1-click Copy transitions to Copied
    const copyBtn = page.getByTestId('copy-markdown');
    await copyBtn.click();
    await expect(copyBtn).toHaveText('Copied');
  });

  test('/badges is responsive on 390x844 mobile with zero horizontal overflow', async ({ page }) => {
    await mockTierboardApi(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/badges');

    await expect(page.getByRole('heading', { name: 'Embeddable Prestige Badges' })).toBeVisible();
    await expect(page.getByTestId('snippet-url')).toContainText('/api/badge/');

    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth - window.innerWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
