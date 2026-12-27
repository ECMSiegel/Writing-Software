import { expect, test, type Page } from "@playwright/test";
import { create as newProject } from "./pages-helpers";

// WS-15: the top bar's sidebar button does what Toggle sidebar does: pin and unpin.

async function create(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await newProject(page, "Sidebar button");
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);
}

const storedPinned = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}").pinned as boolean | undefined);

/** Docked (pinned) or not, as drawn and as stored. */
async function expectPinned(page: Page, pinned: boolean) {
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(pinned ? 1 : 0);
  await expect(page.locator(".sidebar-shell.is-overlay")).toHaveCount(pinned ? 0 : 1);
  await expect.poll(() => storedPinned(page)).toBe(pinned);
}

test("the top bar's sidebar button unpins the sidebar, and pins it again on the second press", async ({ page }) => {
  await create(page);
  const button = page.locator("header.topbar").getByRole("button", { name: "Toggle sidebar" });
  await button.click();
  await expectPinned(page, false);
  await button.click();
  await expectPinned(page, true);
});
