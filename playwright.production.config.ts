import { defineConfig, devices } from "@playwright/test";
import { createHash, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";

const testIssuer = process.env.SE_CONNECT_TEST_TLS_ISSUER;
const args = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];
if (testIssuer) {
  // Windows homologation can pin the proxy's test issuer without altering system trust.
  const key = new X509Certificate(readFileSync(testIssuer)).publicKey.export({ format: "der", type: "spki" });
  args.push(`--ignore-certificate-errors-spki-list=${createHash("sha256").update(key).digest("base64")}`);
}

export default defineConfig({
  testDir: "./tests/production",
  testMatch: process.env.SE_CONNECT_TEST_SCREEN_SHARING === "1" ? "screen-sharing.spec.ts" : "stack.spec.ts",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 90_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.SE_CONNECT_TEST_APP_URL ?? "https://localhost:3443",
    launchOptions: { args },
  },
});
