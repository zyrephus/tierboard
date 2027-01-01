import { test, expect } from '@playwright/test';
import { SECTORS } from '../lib/data';
import { mockTierboardApi } from './fixtures/mockApi';

test.describe('Suggest API sector validation & vote history persistence', () => {
  test('POST /api/suggest validates all 19 sectors and rejects unknown sectors with HTTP 400', async ({ request }) => {
    const previouslyRejected = [
      'devtools',
      'security',
      'social',
      'creative',
      'commerce',
      'travel',
      'education',
    ];

    // Confirm all 7 previously-rejected sectors are present in SECTORS
    const allSectorIds = SECTORS.map(s => s.id);
    expect(allSectorIds).toHaveLength(19);
    for (const id of previouslyRejected) {
      expect(allSectorIds).toContain(id);
    }

    // Every sector in SECTORS must pass route validation (must NOT return 400).
    // In PLAYWRIGHT_MOCK_API=1 mode without live Supabase credentials, the request
    // passes validation and reaches Supabase insert (returning 500 rather than 400).
    for (const sectorId of allSectorIds) {
      const res = await request.post('/api/suggest', {
        data: {
          type: 'missing_company',
          companyName: `TestCo ${sectorId}`,
          tagline: `Testing ${sectorId} sector validation`,
          sectors: [sectorId],
        },
      });
      expect(
        res.status(),
        `Expected sector "${sectorId}" to pass validation (not 400), got ${res.status()}`,
      ).not.toBe(400);
    }

    // Unknown sector must still be rejected with HTTP 400
    const badRes = await request.post('/api/suggest', {
      data: {
        type: 'missing_company',
        companyName: 'Invalid Sector Co',
        tagline: 'Should fail validation',
        sectors: ['nonexistent_sector'],
      },
    });
    expect(badRes.status()).toBe(400);
    expect(await badRes.json()).toEqual({ error: 'bad_request' });
  });

  test('Suggest modal renders all 19 sectors and submits newly-supported sectors cleanly', async ({ page }) => {
    const api = await mockTierboardApi(page);

    await page.goto('/board');
    await page.evaluate(() => {
      localStorage.setItem('tierboard:userVotes', '3');
    });
    await page.reload();

    await page.getByRole('button', { name: '+ Missing a company?' }).click();
    const dialog = page.getByRole('dialog', { name: 'Suggest a company' });
    await expect(dialog).toBeVisible();

    const chips = dialog.locator('.modal-sector-chip');
    await expect(chips).toHaveCount(SECTORS.length);

    const nameInput = dialog.getByPlaceholder('e.g. Palantir');
    const taglineInput = dialog.getByPlaceholder('One-line description');
    await nameInput.fill('Wiz');
    await expect(nameInput).toHaveValue('Wiz');
    await taglineInput.click();
    await taglineInput.fill('Cloud security platform for modern infrastructure');
    await expect(taglineInput).toHaveValue('Cloud security platform for modern infrastructure');
    await dialog.locator('.modal-sector-chip', { hasText: 'Security' }).click();
    await dialog.locator('.modal-sector-chip', { hasText: 'Dev Tools' }).click();

    await dialog.getByRole('button', { name: 'Submit suggestion' }).click();
    await expect(dialog.locator('.modal-success')).toContainText("Thanks — we'll review your suggestion.");

    expect(api.suggestions).toHaveLength(1);
    expect(api.suggestions[0]).toEqual({
      type: 'missing_company',
      companyName: 'Wiz',
      tagline: 'Cloud security platform for modern infrastructure',
      sectors: ['security', 'devtools'],
    });
  });

  test('persists vote history in localStorage across reloads', async ({ page }) => {
    await mockTierboardApi(page);

    await page.goto('/');
    const cards = page.locator('button.company-card');
    await expect(cards).toHaveCount(2);

    await cards.nth(0).click();

    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const raw = localStorage.getItem('tierboard:voteHistory');
          return raw ? JSON.parse(raw).length : 0;
        });
      })
      .toBe(1);

    await page.reload();
    await expect(cards).toHaveCount(2);

    const storedAfterReload = await page.evaluate(() => {
      const raw = localStorage.getItem('tierboard:voteHistory');
      return raw ? JSON.parse(raw) : [];
    });
    expect(storedAfterReload).toHaveLength(1);
    expect(typeof storedAfterReload[0].winner).toBe('string');
    expect(typeof storedAfterReload[0].loser).toBe('string');
    expect(typeof storedAfterReload[0].ts).toBe('number');
  });
});
