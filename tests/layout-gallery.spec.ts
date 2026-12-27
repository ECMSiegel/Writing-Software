import { test, type Page, type TestInfo } from "@playwright/test";
import { SURFACES, settle } from "./helpers/galleryStates";

// The list of states lives in tests/helpers/galleryStates.ts (shared with tests/fp-parity.spec.ts).
// Layout-primitives screenshot gallery (plan T0 step 6). Only runs with GALLERY=1:
//   GALLERY=1 PLAYWRIGHT_PORT=<port> npx playwright test tests/layout-gallery.spec.ts --output test-results/<T>
// Writes <name>-<theme>.png (1440 x 900, light and dark) into each test's own output folder.
// Isolated browser storage only: every project is created through the app's UI.

async function shot(page: Page, testInfo: TestInfo, name: string, theme: string) {
  await settle(page);
  await page.screenshot({ path: testInfo.outputPath(`${name}-${theme}.png`) });
}

test.describe("layout gallery", () => {
  test.skip(!process.env.GALLERY, "screenshot gallery: run with GALLERY=1");
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

  for (const theme of ["light", "dark"] as const) {
    test.describe(theme, () => {
      test.use({ colorScheme: theme });
      for (const surface of SURFACES) {
        test(`${surface.name} (${theme})`, async ({ page }, testInfo) => {
          await surface.run(page);
          await shot(page, testInfo, surface.name, theme);
        });
      }
    });
  }
});
