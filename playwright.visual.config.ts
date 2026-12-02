import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3101";

export default defineConfig({
  testDir: "./tests/visual",
  outputDir: "./artifacts/visual/test-results",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
  },
  webServer: {
    command: "npm run dev -- --port 3101",
    url: baseURL,
    reuseExistingServer: false,
  },
});
