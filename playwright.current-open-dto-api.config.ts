import { defineConfig } from '@playwright/test';
import path from 'node:path';

const artifactDir = process.env.PLM_CURRENT_OPEN_DTO_API_ARTIFACT_DIR;
if (!artifactDir || !path.isAbsolute(artifactDir)) {
  throw new Error('An absolute private open DTO API artifact directory is required');
}
export default defineConfig({
  testDir: './tests',
  testMatch: /current-open-dto-api(?:-reconcile)?\.spec\.ts$/,
  fullyParallel: false, workers: 1, retries: 0, maxFailures: 1, timeout: 180_000,
  expect: { timeout: 15_000 },
  outputDir: path.join(artifactDir, 'test-results'),
  reporter: [['list'], ['json', { outputFile: path.join(artifactDir, 'playwright-results.private.json') }]],
  use: {
    locale: 'zh-CN', viewport: { width: 1440, height: 900 }, serviceWorkers: 'block',
    timezoneId: 'Asia/Shanghai', screenshot: 'only-on-failure', trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.PLM_E2E_CHROMIUM || '/usr/bin/google-chrome' },
  },
});
