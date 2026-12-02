import { expect, test, type Page } from "@playwright/test";
import { create, setZoom } from "./pages-helpers";

// With the system's Reduce Motion on, a popover unmounts the moment it closes. The More menu used to close in a
// capture-phase handler that React flushes before the bubble phase, so the button's own onClick never ran.

async function openMore(page: Page) {
  await page.mouse.move(640, 500); // the icon dock magnifies under a resting pointer, which is never "stable"
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "More formatting" });
  await expect(menu).toBeVisible();
  return menu;
}

for (const reduced of [true, false]) {
  test.describe(`Reduce Motion ${reduced ? "on" : "off"}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
      await create(page, "More menu");
      // Page view starts on; the Page view button and the others live in More at this width.
      await expect(page.getByRole("button", { name: "Page view", exact: true })).toHaveCount(0);
    });

    test("clicking three More-menu buttons works", async ({ page }) => {
      let menu = await openMore(page);
      await menu.getByRole("button", { name: "Align center", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "More formatting" })).toHaveCount(0);
      menu = await openMore(page);
      await expect(menu.getByRole("button", { name: "Align center", exact: true })).toHaveAttribute("aria-pressed", "true");
      await menu.getByRole("button", { name: "Justify", exact: true }).click();
      menu = await openMore(page);
      await expect(menu.getByRole("button", { name: "Justify", exact: true })).toHaveAttribute("aria-pressed", "true");
      await menu.getByRole("button", { name: "Page view", exact: true }).click();
      await expect(page.locator(".is-continuous").first()).toBeVisible();
    });

    test("pressing Enter on three More-menu buttons works", async ({ page }) => {
      const press = async (name: string) => {
        const menu = await openMore(page);
        await menu.getByRole("button", { name, exact: true }).focus();
        await page.keyboard.press("Enter");
      };
      await press("Align right");
      let menu = await openMore(page);
      await expect(menu.getByRole("button", { name: "Align right", exact: true })).toHaveAttribute("aria-pressed", "true");
      await menu.getByRole("button", { name: "Justify", exact: true }).focus();
      await page.keyboard.press("Enter");
      menu = await openMore(page);
      await expect(menu.getByRole("button", { name: "Justify", exact: true })).toHaveAttribute("aria-pressed", "true");
      await menu.getByRole("button", { name: "Page view", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".is-continuous").first()).toBeVisible();
    });

    test("a Page setup panel row and a bar dropdown still work", async ({ page }) => {
      const menu = await openMore(page);
      await menu.getByRole("button", { name: "Page setup", exact: true }).click();
      const setup = page.getByRole("dialog", { name: "Page setup" });
      await expect(setup).toBeVisible();
      await setup.getByRole("button", { name: "Paper size" }).click();
      await page.getByRole("option", { name: "Legal", exact: true }).click();
      await expect
        .poll(() => page.locator(".editor-paper").evaluate((el) => getComputedStyle(el).getPropertyValue("--page-width").trim()))
        .toBe("816px");
      await page.keyboard.press("Escape");
      await setZoom(page, 125);
    });
  });
}
