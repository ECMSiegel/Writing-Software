import { expect, test, type Page } from "@playwright/test";
import { create, settle } from "./pages-helpers";

// FIN-4a: a sidebar shown over the page (tucked in a small window, or unpinned) closes when the mouse leaves it after
// a click on a row, and on a press on the page. Keyboard use, a field and an open menu keep it.
const shell = (page: Page) => page.locator(".sidebar-shell");
const onPage = { x: 600, y: 420 };

async function open(page: Page) {
  await page.mouse.move(onPage.x, onPage.y);
  await page.mouse.move(2, 300, { steps: 6 });
  await expect(shell(page)).toHaveClass(/is-revealed/);
  // Stay on the edge until the sliding panel actually reaches the pointer's next stop.
  await expect.poll(() => page.locator(".sidebar").evaluate(el => el.getBoundingClientRect().left)).toBe(0);
  await page.mouse.move(120, 300, { steps: 4 });
}
const leave = (page: Page) => page.mouse.move(onPage.x, onPage.y, { steps: 12 });

for (const how of ["tucked at 850 x 600", "unpinned at 1400 x 900"] as const) {
  test.describe(how, () => {
    test.beforeEach(async ({ page }) => {
      const narrow = how.startsWith("tucked");
      await page.setViewportSize(narrow ? { width: 850, height: 600 } : { width: 1400, height: 900 });
      await create(page, "Overlay closes");
      if (!narrow) await page.getByRole("button", { name: "Toggle sidebar" }).click();
      await page.mouse.move(onPage.x, onPage.y);
      await expect(shell(page)).toHaveClass(/is-overlay/);
      await expect(shell(page)).not.toHaveClass(/is-revealed/);
      await settle(page);
    });

    for (const row of ["Read manuscript", "Comments", "Opening", "Research"])
      test(`leaving after a click on ${row} closes it`, async ({ page }) => {
        await open(page);
        await page.locator(".sidebar .group-title, .sidebar .entry-main").filter({ hasText: row }).first().click();
        await expect(shell(page)).toHaveClass(/is-revealed/);
        await leave(page);
        await expect(shell(page)).not.toHaveClass(/is-revealed/);
      });

    test("a press on the page closes it, also when it was shown by keyboard", async ({ page }) => {
      await page.getByRole("button", { name: "Show sidebar" }).focus();
      await page.keyboard.press("Enter");
      await expect(shell(page)).toHaveClass(/is-revealed/);
      await page.mouse.down();
      await expect(shell(page)).not.toHaveClass(/is-revealed/);
      await page.mouse.up();
      await expect(page.locator(".ProseMirror").first()).toBeFocused();
    });

    test("a page press closes a mouse-opened sidebar even with search focused", async ({ page }) => {
      await open(page);
      await page.getByPlaceholder("Find in project").click();
      await leave(page);
      await expect(shell(page)).toHaveClass(/is-revealed/);
      await page.mouse.click(onPage.x, onPage.y);
      await expect(shell(page)).not.toHaveClass(/is-revealed/);
    });

    test("the search field and keyboard focus keep it when the mouse leaves", async ({ page }) => {
      await open(page);
      const find = page.locator(".sidebar").getByPlaceholder("Find in project");
      await find.click();
      await leave(page);
      await settle(page);
      await expect(find).toBeFocused();
      await expect(shell(page)).toHaveClass(/is-revealed/);
      await page.keyboard.press("Tab");
      await expect(page.locator(".sidebar :focus-visible")).toHaveCount(1);
      await page.mouse.move(120, 300, { steps: 4 });
      await leave(page);
      await settle(page);
      await expect(shell(page)).toHaveClass(/is-revealed/);
    });

    test("an open menu keeps it when the mouse leaves", async ({ page }) => {
      await open(page);
      await page.locator(".sidebar .entry-main").first().click({ button: "right" });
      await expect(page.getByRole("menu")).toBeVisible();
      await leave(page);
      await settle(page);
      await expect(page.getByRole("menu")).toBeVisible();
      await expect(shell(page)).toHaveClass(/is-revealed/);
    });

    test("leaving with the mouse button down keeps it open", async ({ page }) => {
      await open(page);
      await page.mouse.down();
      await leave(page);
      await expect(shell(page)).toHaveClass(/is-revealed/);
      await page.mouse.up();
    });

    test("a press inside the Settings dialog is not a page press", async ({ page }) => {
      await page.getByRole("button", { name: "Show sidebar" }).press("Enter");
      await page.locator(".sidebar [data-row-id=settings]").press("Enter");
      const dialog = page.getByRole("dialog", { name: "Settings" });
      await expect(dialog).toBeVisible();
      await expect(shell(page)).toHaveClass(/is-revealed/);
      const tab = dialog.getByRole("tab", { name: "Writing", exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect(shell(page)).toHaveClass(/is-revealed/);
    });
  });
}
