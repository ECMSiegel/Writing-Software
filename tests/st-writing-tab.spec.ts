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
