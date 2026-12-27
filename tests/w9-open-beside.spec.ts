import { test, expect, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";
import { addSection, row } from "./helpers/sidebar";

// KB-9: when the only open section is the one shown, its "Open beside" button and menu item are disabled.
// With two panes open, every row's button is enabled again.

const beside = (page: Page, title: string) => page.getByRole("button", { name: `Open ${title} beside`, exact: true });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("one open section: its Open beside button and menu item are disabled; the other row's button is enabled", async ({ page }) => {
  await create(page, "Open beside dim");
  await setPageView(page, false);
  await addSection(page, "Introduction");
  await addSection(page, "Methods");
  await row(page, "Introduction").click();
  await expect(beside(page, "Introduction")).toBeVisible();

  await expect(beside(page, "Introduction")).toBeDisabled();
  await expect(beside(page, "Methods")).toBeEnabled();

  await row(page, "Introduction").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Open beside", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
});

test("two panes open: every row's Open beside button is enabled again", async ({ page }) => {
  await create(page, "Open beside both");
  await setPageView(page, false);
  await addSection(page, "Introduction");
  await addSection(page, "Methods");
  await row(page, "Introduction").click();
  await row(page, "Methods").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);

  await expect(beside(page, "Introduction")).toBeEnabled();
  await expect(beside(page, "Methods")).toBeEnabled();
});
