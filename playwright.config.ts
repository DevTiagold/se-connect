import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3100",
    url: baseURL,
    reuseExistingServer: false,
    // The production build serves HTTP here, with no LiveKit administrative API.
    env: {
      LIVEKIT_URL: baseURL,
      NEXT_PUBLIC_LIVEKIT_URL: "wss://unavailable.invalid",
      LIVEKIT_API_KEY: "test-unavailable",
      LIVEKIT_API_SECRET: "a".repeat(32),
      SE_CONNECT_SESSION_SECRET: "b".repeat(32),
    },
  },
});
