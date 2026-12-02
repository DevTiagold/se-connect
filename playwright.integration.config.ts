import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3102";

export default defineConfig({
  testDir: "./tests/integration",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 90_000,
  use: { baseURL, ...devices["Desktop Chrome"], trace: "off", screenshot: "off", video: "off" },
  webServer: {
    command: "npm run dev -- --port 3102",
    url: baseURL,
    reuseExistingServer: false,
  },
});
