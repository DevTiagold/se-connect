import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";
const fixturePort = "3199";
const fixtureToken = "playwright-fixture-only";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "node tests/support/redis-http-fixture.ts",
      url: "http://127.0.0.1:" + fixturePort + "/health",
      reuseExistingServer: false,
      env: { SE_CONNECT_FIXTURE_PORT: fixturePort, SE_CONNECT_FIXTURE_TOKEN: fixtureToken },
    },
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 3100",
      url: baseURL,
      reuseExistingServer: false,
      env: {
        UPSTASH_REDIS_REST_URL: "http://127.0.0.1:" + fixturePort,
        UPSTASH_REDIS_REST_TOKEN: fixtureToken,
      },
    },
  ],
});
