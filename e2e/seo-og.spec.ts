import { test, expect } from '@playwright/test';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

test.describe('SEO: sitemap and OG images', () => {
  test('sitemap.xml lists static routes including /methodology', async ({ request }) => {
    const res = await request.get('/sitemap.xml');
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain('https://tierboard.xyz/methodology');
    expect(body).toContain('https://tierboard.xyz/board');
  });

  test('home OG image renders as PNG', async ({ request }) => {
    const res = await request.get('/opengraph-image');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
    const buf = await res.body();
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 4).equals(PNG_MAGIC)).toBe(true);
  });

  test('company OG image renders as PNG (graceful fallback without DB)', async ({ request }) => {
    const res = await request.get('/company/openai/opengraph-image');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
    const buf = await res.body();
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 4).equals(PNG_MAGIC)).toBe(true);
  });
});
