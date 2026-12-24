import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// ST-8: Settings > Writing -- Footer items right after the toolbar list, the dimmed-text opacity as a percent, and no
// faint Reset on a row that is at its default.

async function writing(page: Page, title: string) {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, title);
  const settings = await openSettings(page, "Writing");
  return { settings, panel: settings.getByRole("tabpanel") };
}

test("ST-8: the footer's list comes right after the toolbar's, in one group", async ({ page }) => {
  const { panel } = await writing(page, "Writing order");
  const strips = panel.locator('[data-group="writing:Toolbar and strip"] [data-setting]');
  expect(await strips.evaluateAll((rows) => rows.map((row) => row.getAttribute("data-setting")))).toEqual(["toolbar.order", "footer.items"]);
});

test("ST-8: Dimmed text opacity reads as a percent; the slider keeps its stored number", async ({ page }) => {
  const { panel } = await writing(page, "Writing percent");
  const row = panel.locator('[data-setting="focus.dim"]');
  await expect(row.locator(".settings-value")).toHaveText("35%");
  await expect(panel.getByLabel("Dimmed text opacity")).toHaveValue("0.35");
});

test("ST-8: a row at its default shows no Reset on hover or keyboard focus", async ({ page }) => {
  const { panel } = await writing(page, "Writing reset");
  const row = panel.locator('[data-setting="focus.dim"]');
  const reset = row.locator("button.settings-reset");
  await expect(reset).toBeDisabled();
  await row.scrollIntoViewIfNeeded();
  await row.hover();
  await expect.poll(() => reset.evaluate((b) => getComputedStyle(b).opacity), { message: "hovered" }).toBe("0");
  await page.mouse.move(0, 0);
  await panel.getByLabel("Dimmed text opacity").focus();
  await expect.poll(() => reset.evaluate((b) => getComputedStyle(b).opacity), { message: "focus inside the row" }).toBe("0");
});

// Pictures: Settings > Writing, screens 1 to 3 (the panel scrolled by one panel height each), light and dark.
// Question: is Footer items right after the toolbar list, does the opacity read 35%, and is there no faint Reset on rows
// at rest?
for (const [width, height] of [[2560, 1415], [1240, 840]] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`ST-8 shots: Writing screens 1 to 3 at ${width} x ${height}, ${scheme}`, async ({ page }, testInfo) => {
      const { panel } = await writing(page, `Writing ${width} ${scheme}`);
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme });
      await page.mouse.move(0, 0);
      for (const screen of [1, 2, 3]) {
        await panel.evaluate((el, n) => { el.scrollTop = (n - 1) * el.clientHeight; }, screen);
        await page.screenshot({ path: testInfo.outputPath(`st8-writing-${screen}-${width}-${scheme}.png`) });
      }
      // Screens 1 to 3 end inside the toolbar list: one more picture shows the footer's.
      await panel.locator('[data-setting="footer.items"]').evaluate((row) => row.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: testInfo.outputPath(`st8-writing-footer-${width}-${scheme}.png`) });
    });
  }
}
