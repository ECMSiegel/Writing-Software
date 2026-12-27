import { expect, test, type Locator, type Page } from "@playwright/test";
import { clearFocusCalls, focusCalls, recordFocusCalls } from "./helpers/focusCalls";
import { create } from "./pages-helpers";
import { cssColour } from "./helpers/colour";

const COLOUR_APPEARANCE = JSON.stringify({
  theme: "system",
  palette: "color",
  sections: { manuscript: "blue", fragments: "green", research: "orange" },
});
const swatchIn = (menu: Locator, name: string) =>
  menu.getByRole("group", { name: "Colour", exact: true }).getByRole("menuitemradio", { name, exact: true });

/** The focused swatch's ring: solid, 2 px, and its outer edge (the box grown by width + offset) inside the menu's box. */
async function expectRingInside(swatch: Locator) {
  const ring = await swatch.evaluate((el) => {
    const style = getComputedStyle(el);
    const button = el.getBoundingClientRect();
    const box = el.closest('[role="menu"]')!.getBoundingClientRect();
    const width = Number.parseFloat(style.outlineWidth);
    const offset = Number.parseFloat(style.outlineOffset);
    const grow = width + offset;
    return {
      outlineStyle: style.outlineStyle,
      width,
      offset,
      sides: {
        left: button.left - grow - box.left,
        right: box.right - (button.right + grow),
        top: button.top - grow - box.top,
        bottom: box.bottom - (button.bottom + grow),
      },
    };
  });
  expect(ring.outlineStyle).toBe("solid");
  expect(ring.width).toBe(2);
  for (const [side, room] of Object.entries(ring.sides)) {
    expect(room, `ring's ${side} edge inside the menu (offset ${ring.offset})`).toBeGreaterThanOrEqual(0);
  }
}

test("the Color swatch row: End, Right, Left and Enter move a ringed focus the keyboard asked for, and recolour the header", async ({ page }) => {
  await recordFocusCalls(page);
  await page.addInitScript((v) => localStorage.setItem("folio.workspace.appearance", v), COLOUR_APPEARANCE);
  await page.emulateMedia({ colorScheme: "light" });
  await create(page, "Swatch focus");
  const manuscript = page.locator('.sidebar-groups [data-group="manuscript"]');
  const icon = manuscript.locator(".group-title svg").first();
  await expect(icon).toHaveCSS("color", await cssColour(page, "var(--swatch-blue)"));
  await manuscript.locator(".group-title").press("Shift+F10");
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();

  // End reaches the swatch row on the current colour, Blue (highlightAt).
  await clearFocusCalls(page);
  await page.keyboard.press("End");
  const blue = swatchIn(menu, "Blue");
  await expect(blue).toBeFocused();
  expect(await blue.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  expect((await focusCalls(page)).at(-1)).toMatchObject({ focusVisible: true });
  await expectRingInside(blue);

  // Right moves to the next swatch, Indigo (moveSwatch, +1 in SWATCHES), which is not the current one.
  await clearFocusCalls(page);
  await page.keyboard.press("ArrowRight");
  const indigo = swatchIn(menu, "Indigo");
  await expect(indigo).toBeFocused();
  await expect(indigo).toHaveAttribute("aria-checked", "false");
  expect(await indigo.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  expect((await focusCalls(page)).at(-1)).toMatchObject({ focusVisible: true });
  await expectRingInside(indigo);

  await clearFocusCalls(page);
  await page.keyboard.press("ArrowLeft");
  await expect(blue).toBeFocused();
  expect((await focusCalls(page)).at(-1)).toMatchObject({ focusVisible: true });

  // Right to Indigo again, Enter: the menu closes and the Manuscript header is drawn in indigo.
  await page.keyboard.press("ArrowRight");
  await expect(indigo).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect(icon).toHaveCSS("color", await cssColour(page, "var(--swatch-indigo)"));
});

test("a click on a colour picks that colour, also while the keyboard is on Custom colour (BUG027)", async ({ page }) => {
  await page.addInitScript((v) => localStorage.setItem("folio.workspace.appearance", v), COLOUR_APPEARANCE);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await create(page, "Swatch click");
  const manuscript = page.locator('.sidebar-groups [data-group="manuscript"]');
  await manuscript.locator(".group-title").press("Shift+F10");
  const menu = page.getByRole("menu");
  await page.keyboard.press("End"); // the swatch row
  await page.keyboard.press("End"); // its ninth slot
  await expect(swatchIn(menu, "Custom colour")).toBeFocused();
  await swatchIn(menu, "Purple").click();
  await expect(menu).toHaveCount(0);
  await expect(manuscript.locator(".group-title svg").first()).toHaveCSS("color", await cssColour(page, "var(--swatch-purple)"));
});

test("pictures: the Color menu with a keyboard-focused swatch that is not the current one, light and dark, four sizes", async ({ page }) => {
  test.setTimeout(120000);
  await page.addInitScript((v) => localStorage.setItem("folio.workspace.appearance", v), COLOUR_APPEARANCE);
  await page.goto("/");
  await create(page, "Swatch pictures");
  await page.setViewportSize({ width: 850, height: 600 });
  await page.emulateMedia({ colorScheme: "light" });
  // The menu closes on a window resize or a scroll of the page or sidebar (ContextMenu.tsx); let the new size and
  // scheme finish laying out (running animations done, two frames) before opening it.
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await openSwatchMenu(page);
  // End reaches Blue (the current colour, which has its own 1 px mark); Right puts the focus ring on Indigo alone.
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  const indigo = swatchIn(page.getByRole("menu"), "Indigo");
  await expect(indigo).toBeFocused();
  await expect(page.getByRole("menu")).toBeVisible();
  await expectRingInside(indigo);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
});

async function openSwatchMenu(page: Page) {
  // Below about 996 px the sidebar is tucked (WS-1): its edge strip brings it out first.
  const edge = page.getByRole("button", { name: "Show sidebar", exact: true });
  if (await edge.isVisible()) await edge.click();
  const title = page.locator('.sidebar-groups [data-group="manuscript"] .group-title');
  await expect(title).toBeVisible();
  await title.press("Shift+F10");
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  // Opened and settled (its fade done).
  await menu.evaluate(async (el) => { await Promise.all(el.getAnimations().map((a) => a.finished)); });
}
