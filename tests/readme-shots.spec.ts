import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { closeSettings } from "./helpers/settings";
import { buildDemoProject, groupTitle, openRow, row } from "./helpers/readmeDemo";

// README screenshots (board task T318). Only runs with README_SHOTS=1:
//   README_SHOTS=1 PLAYWRIGHT_PORT=<port> npx playwright test tests/readme-shots.spec.ts --output test-results/T318
// Builds a demo project ("The Erie Canal and the Making of New York") through the app's own UI in the
// browser preview (isolated test storage, never a real project) and writes six PNGs, 1440 x 900 at
// device scale factor 2, into docs/evidence/readme/. No import("/src/...") in the page: it also runs
// against the built app. The colour for "Part two" is picked from the swatch row
// in the header's right-click menu.

const OUT = "docs/evidence/readme";

async function settle(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" && a.playState !== "pending"),
  );
  await page.waitForTimeout(200);
}

/** Moves the pointer onto plain page background and takes the PNG: no hover, tooltip or open menu. */
async function shot(page: Page, name: string, clip?: { x: number; y: number; width: number; height: number }) {
  // FP30: Escape would close the Settings popover itself, so it is not pressed while Settings is the picture.
  if (!(await page.getByRole("dialog", { name: "Settings" }).count())) await page.keyboard.press("Escape");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); // no focus ring on a sidebar row
  await page.mouse.move(720, 899);
  await settle(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, clip });
}

async function openBeside(page: Page, title: string) {
  await row(page, title).first().hover();
  await page.getByRole("button", { name: `Open ${title} beside` }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
}

test.describe("README screenshots", () => {
  test.skip(!process.env.README_SHOTS, "README screenshots: run with README_SHOTS=1");
  test.use({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    colorScheme: "light",
  });

  test("demo project and the six images", async ({ page }) => {
    test.setTimeout(300_000);
    await buildDemoProject(page, ["Harbor Stories", "Lecture Notes: American History"], async () => {
      const toast = page.getByText("Selected sources added.", { exact: true });
      await toast.locator("xpath=..").getByRole("button").click();
      await expect(toast).toHaveCount(0);
    });

    // One pane with the sidebar and the coloured headers.
    await openRow(page, "Towns on the Towpath");
    await shot(page, "writing-light");

    await openRow(page, "Building the Ditch");
    await groupTitle(page, "Research").click();
    await expect(page.locator(".research-panel")).toBeVisible();
    await page.locator(".source-item", { hasText: "The Long Ditch" }).locator(".source-toggle").click();
    await shot(page, "research-light");

    await groupTitle(page, "Research").click();
    await openRow(page, "Introduction");
    await setPageView(page, true);
    await page.emulateMedia({ colorScheme: "dark" });
    await shot(page, "writing-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await setPageView(page, false);

    // Settings, Appearance tab: appearance, palette, interface font.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    // FP30: Settings opens as one popover with tabs; the README caption describes the Appearance tab.
    await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await settle(page);
    await shot(page, "customise-light");
    await closeSettings(page);

    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
    // Cropped above the browser-preview footnote line, which is a test-build artefact.
    await shot(page, "projects-light", { x: 0, y: 0, width: 1440, height: 400 });

    // Hero, last because a split stays open: two sections side by side, sidebar docked, Color palette.
    await page.getByText(/^The Erie Canal and the Ma/).first().click();
    await openRow(page, "Building the Ditch");
    await openBeside(page, "Towns on the Towpath");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
    await shot(page, "split-light");
  });
});
