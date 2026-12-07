import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { ink } from "./layout-helpers";
import { SURFACES, richProject, settle } from "./helpers/galleryStates";

// The list of states lives in tests/helpers/galleryStates.ts (shared with tests/fp-parity.spec.ts).
// Layout-primitives screenshot gallery (plan T0 step 6). Only runs with GALLERY=1:
//   GALLERY=1 PLAYWRIGHT_PORT=<port> npx playwright test tests/layout-gallery.spec.ts --output test-results/<T>
// Writes <name>-<theme>.png (1440 x 900, light and dark) into each test's own output folder. The "before"
// set is in docs/agent-work/2026-11-12-layout-primitives/gallery/before/; copy a later run to
// gallery/after/. Isolated browser storage only: every project is created through the app's UI.

const sidebar = (page: Page) => page.locator(".sidebar");

async function shot(page: Page, testInfo: TestInfo, name: string, theme: string) {
  await settle(page);
  await page.screenshot({ path: testInfo.outputPath(`${name}-${theme}.png`) });
}

test.describe("layout gallery", () => {
  test.skip(!process.env.GALLERY, "screenshot gallery: run with GALLERY=1");
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

  test("ink() measures drawn text and icons inside their boxes", async ({ page }) => {
    await richProject(page);
    for (const target of [
      sidebar(page).locator(".entry-main").first(),
      sidebar(page).locator(".entry-main svg").first(),
      page.locator(".topbar").getByRole("button", { name: "Export", exact: true }),
    ]) {
      const box = (await target.boundingBox())!;
      const i = await ink(target);
      expect(i.right - i.left).toBeGreaterThan(0);
      expect(i.bottom - i.top).toBeGreaterThan(0);
      expect(i.left).toBeGreaterThanOrEqual(box.x - 0.5);
      expect(i.right).toBeLessThanOrEqual(box.x + box.width + 0.5);
      expect(i.top).toBeGreaterThanOrEqual(box.y - 0.5);
      expect(i.bottom).toBeLessThanOrEqual(box.y + box.height + 0.5);
    }
  });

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
