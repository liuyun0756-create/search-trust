import { defineConfig, devices } from "@playwright/test";
import { E2E_IDENTITY } from "./src/lib/e2e-v22/config";

const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  globalSetup: "./e2e/support/warm-method-routes.ts",
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  // Private saved-input previews run only through their dedicated configs.
  testIgnore: ["**/capability-candidates.spec.ts", "**/identity-review.spec.ts"],
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  outputDir: "output/playwright/test-results",
  reporter: [
    ["line"],
    ["html", { outputFolder: "output/playwright/report", open: "never" }],
  ],
  use: {
    baseURL,
    locale: "en-US",
    timezoneId: "UTC",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "off",
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    // CI needs a fresh, complete CSS build and a stable server. Next's dev
    // compiler can reload a sibling journey and erase interactive state.
    command: process.env.CI
      ? "npm run build && npm run start -- -H 127.0.0.1 -p 3100"
      : "npm run dev:e2e",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      VERCEL_ENV: "",
      V22_PUBLIC_ENTRY_ENABLED: "true",
      V22_LOCAL_GRID_ENABLED: "true",
      LOCAL_GRID_ACCOUNT_IDS: E2E_IDENTITY.internalUserId,
      NEXT_PUBLIC_E2E_TEST_MODE: "true",
      NEXT_PUBLIC_E2E_BASE_URL: baseURL,
      NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "",
      GOOGLE_CONNECTIONS_ENABLED: "true",
      GOOGLE_GSC_SYNC_ENABLED: "true",
      GOOGLE_GA4_SYNC_ENABLED: "true",
      GOOGLE_GBP_SYNC_ENABLED: "true",
      GOOGLE_VERIFIED_ANALYSIS_ENABLED: "true",
    },
  },
});
