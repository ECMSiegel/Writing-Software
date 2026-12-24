import { expect, test, type Page } from "@playwright/test";
import { create, dense, seedBlocks, setPageView, setZoom } from "./pages-helpers";
import { setRulerBox } from "./helpers/documentSetup";

// MY44f (defect 65): at 150 percent in page view the side ruler was clipped 8 px on its left.

async function leftEdges(page: Page) {
  return page.evaluate(() => ({
    ruler: document.querySelector(".side-ruler")!.getBoundingClientRect().left,
    viewport: document.querySelector(".editor-viewport")!.getBoundingClientRect().left,
  }));
}

test.use({ viewport: { width: 1440, height: 900 } });

test("page view at 150 percent: the side ruler is not clipped on the left", async ({ page }) => {
  await create(page, "MY44f ruler clip");
  await setPageView(page, true);
  await seedBlocks(page, dense(40));
  await setRulerBox(page, "rulerSide", true);
  await setZoom(page, 150);
  await expect(page.locator(".side-ruler").first()).toBeVisible();

  const edges = await leftEdges(page);
  expect(edges.ruler, "side ruler starts left of the viewport and gets clipped").toBeGreaterThanOrEqual(
    edges.viewport - 0.5,
  );
});

test("page view at 100 percent: the side ruler left edge is unchanged by the fix", async ({ page }) => {
  await create(page, "MY44f ruler 100");
  await setPageView(page, true);
  await seedBlocks(page, dense(40));
  await setRulerBox(page, "rulerSide", true);
  await setZoom(page, 100);
  await expect(page.locator(".side-ruler").first()).toBeVisible();

  const edges = await leftEdges(page);
  expect(edges.ruler).toBeGreaterThanOrEqual(edges.viewport - 0.5);
});

const SHOTS = process.env.MY44F_SHOTS ?? "node_modules/.cache/personal-word-beta/MY44f-shots";

for (const scheme of ["light", "dark"] as const) {
  for (const zoom of [100, 150] as const) {
    test(`screenshot ${scheme} ${zoom} percent`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await create(page, `MY44f shot ${scheme} ${zoom}`);
      await setPageView(page, true);
      await seedBlocks(page, dense(40));
      await setRulerBox(page, "rulerSide", true);
      await setZoom(page, zoom);
      await expect(page.locator(".side-ruler").first()).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/side-ruler-${scheme}-${zoom}.png` });
    });
  }
}
