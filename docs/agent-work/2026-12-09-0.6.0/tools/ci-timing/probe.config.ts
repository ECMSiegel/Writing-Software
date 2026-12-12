// CI-3r: runs only probe.spec.ts (the marker check), with the project's own settings and server.
import base from "../../../../../playwright.config";
import { defineConfig } from "@playwright/test";

export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "probe.spec.ts",
  webServer: { ...(base.webServer as object), cwd: process.cwd() } as typeof base.webServer,
});
