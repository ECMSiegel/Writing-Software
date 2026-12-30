import { defineConfig } from "@playwright/test";
import { readFileSync } from "node:fs";
import { webkitLaunch } from "./tests/webkit/launch";

const port = process.env.PLAYWRIGHT_PORT || "1420";
const isPreview = process.env.PLAYWRIGHT_PREVIEW === "1";
const outDir = process.env.PW_OUTDIR ? ` --outDir "${process.env.PW_OUTDIR}"` : "";
const command = isPreview
  ? `npm run preview -- --port ${port} --strictPort${outDir}`
  : `npm run dev -- --port ${port}`;

// Old specs were written for the Blank of 0.7.0, its toolbar and its docked sidebar: they are saved as what the
// writer chose. PW_NO_SEED=1 turns this off,
// for the before/after pictures and for checking that a spec does not depend on it.
const storageState = process.env.PW_NO_SEED === "1" ? undefined : {
  cookies: [],
  origins: [{
    origin: `http://127.0.0.1:${port}`,
    localStorage: [{
      name: "folio.workspace.settings",
      value: readFileSync(new URL("./tests/fixtures/old-blank.json", import.meta.url), "utf8"),
    }, {
      name: "folio.workspace.sidebar",
      value: '{"width":270,"pinned":true,"hover":true}',
    }],
  }],
};

export default defineConfig({
  testDir: "./tests",
  timeout: 90000,
  workers: 3,
  // GitHub's hosted runner only (it sets CI): a test that fails there and passes on a retry is
  // reported "flaky", not hidden. Locally CI is unset and nothing is retried.
  retries: process.env.CI ? 2 : 0,
  fullyParallel: false,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    headless: true,
    // WebKit only when a card asks for it: PW_BROWSER=webkit
    browserName: process.env.PW_BROWSER === "webkit" ? "webkit" : "chromium",
    ...(process.env.PW_BROWSER === "webkit" && { launchOptions: webkitLaunch() }),
    // Recording every test costs a third of the processor time. To see one that failed here, run it again with --trace on.
    trace: "on-first-retry",
    storageState,
  },
  webServer: {
    command,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  reporter: "list",
});

