import { defineConfig } from "@playwright/test";

const port = process.env.PLAYWRIGHT_WEB_PORT || "1430";

export default defineConfig({
  testDir: "./tests-web",
  timeout: 90000,
  workers: 3,
  retries: process.env.CI ? 2 : 0,
  fullyParallel: false,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    headless: true,
    browserName: process.env.PW_BROWSER === "webkit" ? "webkit" : "chromium",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node web/build/serve.mjs",
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  reporter: "list",
});
