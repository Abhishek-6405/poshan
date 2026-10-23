import { defineConfig, devices } from "@playwright/test";

/** Browser tests for the main user journey. Starts the API and web app if they are not running. */
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: "http://localhost:5173",
    headless: true,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: "pnpm dev:api",
      url: "http://localhost:3000/health",
      env: {
        POSHAN_AI_TEST_MOCK: "1",
        NODE_ENV: "test",
        E2E_AUTH_LIMIT: "100",
      },
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: "pnpm dev:web",
      url: "http://localhost:5173",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
