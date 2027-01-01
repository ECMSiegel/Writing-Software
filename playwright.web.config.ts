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
    // Nearly every spec starts from an empty browser and expects the Projects page, so each browser here has been
    // welcomed already. welcome.spec.ts empties this and tests-web/door.ts takes it back; a spec that removes everything
    // is a first visitor again. offline.spec.ts serves its own builds 100 ports further on, one for each worker (up to ten).
    storageState: {
      cookies: [],
      origins: [0, ...Array.from({ length: 10 }, (_, worker) => 100 + 10 * worker)].map((on) => ({
        origin: `http://127.0.0.1:${Number(port) + on}`, localStorage: [{ name: "folio.web.welcomed", value: "" }],
      })),
    },
    browserName: process.env.PW_BROWSER === "webkit" ? "webkit" : "chromium",
    // Its WebKit keeps nothing between sessions, so as Safari it would be told that its window is private (O14).
    ...(process.env.PW_BROWSER === "webkit" && {
      launchOptions: webkitLaunch(),
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15 Playwright",
    }),
    // Off a Mac, Chromium says it is Chrome on a Mac, so the app shows and reads Mac keys as it does for its writers.
    // PW_OWN_AGENT=1 turns this off, to compare. On a Mac the line is skipped.
    ...(process.platform !== "darwin" && process.env.PW_BROWSER !== "webkit" && process.env.PW_OWN_AGENT !== "1" && {
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36",
    }),
    trace: "on-first-retry",
  },
  webServer: {
    command: "node web/build/serve.mjs",
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  reporter: "list",
});
