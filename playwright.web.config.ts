import { defineConfig } from "@playwright/test";
import { webkitLaunch } from "./tests/webkit/launch";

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
    // Its WebKit keeps nothing between sessions, so as Safari it would be told that its window is private (O14).
    ...(process.env.PW_BROWSER === "webkit" && {
      launchOptions: webkitLaunch(),
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15 Playwright",
    }),
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node web/build/serve.mjs",
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  reporter: "list",
});
