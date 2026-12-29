import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: 'http://localhost:8080', viewport: { width: 390, height: 760 } },
  webServer: { command: 'npx http-server . -p 8080 -s', url: 'http://localhost:8080', reuseExistingServer: true },
});
