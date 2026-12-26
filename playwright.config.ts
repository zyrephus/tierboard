import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 3000);
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const HAS_LOCAL_ENV =
  fs.existsSync(path.join(__dirname, '.env.local')) ||
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);
const FORCE_MOCK = process.env.PLAYWRIGHT_MOCK_API === '1';

const webServerEnv: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) {
  if (v !== undefined) webServerEnv[k] = v;
}

if (!HAS_LOCAL_ENV || FORCE_MOCK) {
  webServerEnv.NEXT_PUBLIC_SUPABASE_URL = 'https://mock-tierboard.supabase.co';
  webServerEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'mock-publishable-key';
  webServerEnv.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';
  webServerEnv.VOTE_SECRET = 'mock-vote-secret';
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  timeout: 45_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
  ],
  use: {
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: webServerEnv,
  },
});
