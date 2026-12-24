import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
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
      await page.setViewportSize({ width: 1180, height: 800 });
      await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
      await create(page, "More menu");
      // Page view starts on; the Page view button, Align and Page setup live in More at this width.
      await expect(page.getByRole("button", { name: "Page view", exact: true })).toHaveCount(0);
    });

    test("clicking three More-menu buttons works", async ({ page }) => {
      const pick = async (name: string) => {
        const menu = await openMore(page);
        await menu.getByRole("button", { name: "Align", exact: true }).click();
        await page.getByRole("menu", { name: "Align" }).getByRole("menuitemradio", { name, exact: true }).click();
        // CI-3s6: the row's action gives the editor focus one frame later (Tiptap's focus()); wait for it, or it can land
        // after More is open again and take the second Escape below away from More.
        await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeFocused();
      };
      const check = async (name: string) => {
        const menu = await openMore(page);
        await menu.getByRole("button", { name: "Align", exact: true }).click();
        await expect(page.getByRole("menu", { name: "Align" }).getByRole("menuitemradio", { name, exact: true })).toHaveAttribute("aria-checked", "true");
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("button", { name: "More formatting", exact: true })).toHaveAttribute("aria-expanded", "false");
      };
      await pick("Align centre");
      await check("Align centre");
      await pick("Justify");
      await check("Justify");
      const menu = await openMore(page);
      await menu.getByRole("button", { name: "Page view", exact: true }).click();
      await expect(page.locator(".is-continuous").first()).toBeVisible();
    });

    test("pressing Enter on More-menu buttons works", async ({ page }) => {
      let menu = await openMore(page);
      await menu.getByRole("button", { name: "Align", exact: true }).focus();
      await page.keyboard.press("Enter");
      const align = page.getByRole("menu", { name: "Align" });
      const row = (name: string) => align.getByRole("menuitemradio", { name, exact: true });
      // The Align menu moves focus to its checked row on the next frame; a key sent before that lands elsewhere. Wait for
      // that focus, then move to the row as a keyboard user does.
      await expect(row("Align left")).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await expect(row("Align right")).toBeFocused();
      await page.keyboard.press("Enter");
      // CI-3s6: the row's action gives the editor focus one frame later (Tiptap's focus()); wait for it, or it can land
      // after More is open again and take the second Escape below away from More.
      await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeFocused();
      menu = await openMore(page);
      await menu.getByRole("button", { name: "Align", exact: true }).click();
      await expect(page.getByRole("menu", { name: "Align" }).getByRole("menuitemradio", { name: "Align right", exact: true })).toHaveAttribute("aria-checked", "true");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "More formatting", exact: true })).toHaveAttribute("aria-expanded", "false");
      menu = await openMore(page);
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

// T469 (owner answer 2026-12-02 (25)): at about 1400 px (1500 before 0.8.0 shortened the bar) with the sidebar pinned, Headings folds into More formatting
// before Alignment, so Alignment stays on the bar. Where everything fits, both stay on the bar.
const PINNED_SIDEBAR = { width: 270, pinned: true, hover: true, floating: false };

test.describe("Headings folds before Alignment (T469)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((sidebar) => {
      try {
        localStorage.setItem("folio.workspace.sidebar", JSON.stringify(sidebar));
      } catch {
        // Storage can be blocked; the page then keeps its own default.
      }
    }, PINNED_SIDEBAR);
  });

  test("at 1400 px Alignment and Page view stay on the bar and Headings and Text colour are inside More formatting", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await create(page, "Fold order 1400");
    const bar = page.locator(".format-bar");
    await expect(bar.getByRole("button", { name: "Align", exact: true })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Page view", exact: true })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Headings", exact: true })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Text colour and highlight", exact: true })).toHaveCount(0);
    const menu = await openMore(page);
    await expect(menu.getByRole("button", { name: "Headings", exact: true })).toBeVisible();
    await expect(menu.getByRole("button", { name: "Text colour and highlight", exact: true })).toBeVisible();

    const dir = join(process.cwd(), "node_modules/.cache/personal-word-beta/T469-shots");
    mkdirSync(dir, { recursive: true });
    for (const width of [1500, 1400] as const) {
      await page.setViewportSize({ width, height: 900 });
      for (const scheme of ["light", "dark"] as const) {
        await page.keyboard.press("Escape");
        await page.emulateMedia({ colorScheme: scheme });
        await page.screenshot({ path: join(dir, `toolbar-${width}-${scheme}.png`), fullPage: false });
      }
    }
  });

  test("where everything fits, Alignment and Headings are both on the bar", async ({ page }) => {
    await page.setViewportSize({ width: 2400, height: 900 });
    await create(page, "Fold order 2400");
    const bar = page.locator(".format-bar");
    await expect(bar.getByRole("button", { name: "Align", exact: true })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Headings", exact: true })).toBeVisible();
  });
});
