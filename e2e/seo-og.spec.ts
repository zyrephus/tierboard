import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const SHOT_DIR = path.join(__dirname, '..', 'tmp-pr-seo-screenshots');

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
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    fs.writeFileSync(path.join(SHOT_DIR, 'pr1-og-home.png'), buf);
  });

  test('company OG image renders as PNG (graceful fallback without DB)', async ({ request }) => {
    const res = await request.get('/company/openai/opengraph-image');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
    const buf = await res.body();
    expect(buf.length).toBeGreaterThan(1000);
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    fs.writeFileSync(path.join(SHOT_DIR, 'pr1-og-company.png'), buf);
  });
});
