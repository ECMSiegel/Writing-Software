import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// Settings > Appearance > Style: Rounded gives the interface's boxes corners, Square takes them away again, and the
// choice is kept.

const corners = (page: Page, selector: string) =>
  page.locator(selector).filter({ visible: true }).first().evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));

async function openAppearance(page: Page) {
  await openSettings(page);
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
}

const style = (page: Page) => page.getByRole("button", { name: "Style", exact: true });

/** The corners of a menu, a button in Settings and a tick box, read where each can be seen. */
async function read(page: Page) {
  await style(page).click();
  const menu = await corners(page, ".popover");
  await page.keyboard.press("Escape");
  return {
    menu,
    button: await corners(page, '[data-setting="appearance.style"] .dropdown-button'),
    tick: await corners(page, '.settings-page input[type="checkbox"]'),
    window: await corners(page, ".dialog"),
  };
}

async function choose(page: Page, name: "Square" | "Rounded") {
  await style(page).click();
  await page.getByRole("option", { name, exact: true }).click();
}

test("Rounded gives a menu, a button and a tick box corners, Square takes them away, and the choice survives a reload", async ({ page }) => {
  await create(page, "Corners");
  await openAppearance(page);
  await expect(page.locator("html")).not.toHaveAttribute("data-style", /.*/);
  const square = { menu: 0, button: 0, tick: 0, window: 0 };
  const rounded = { menu: 10, button: 6, tick: 3, window: 10 };
  expect(await read(page)).toEqual(square);

  await choose(page, "Rounded");
  await expect(page.locator("html")).toHaveAttribute("data-style", "rounded");
  expect(await read(page)).toEqual(rounded);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-style", "rounded");
  await openAppearance(page);
  expect(await read(page)).toEqual(rounded);

  await choose(page, "Square");
  await expect(page.locator("html")).not.toHaveAttribute("data-style", /.*/);
  expect(await read(page)).toEqual(square);
});

test("the page sheet stays square, and joined buttons have corners only at the two ends of their outline", async ({ page }) => {
  await create(page, "Sheet");
  await openAppearance(page);
  await choose(page, "Rounded");
  const group = page.locator(".settings-page .segmented").first();
  const parts = await group.locator("button").evaluateAll((all) => all.map((el) => {
    const s = getComputedStyle(el);
    return [s.borderTopLeftRadius, s.borderTopRightRadius];
  }));
  expect(await group.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe("6px");
  expect(parts.length).toBeGreaterThan(2);
  expect(parts[0]).toEqual(["6px", "0px"]);
  expect(parts[parts.length - 1]).toEqual(["0px", "6px"]);
  for (const middle of parts.slice(1, -1)) expect(middle).toEqual(["0px", "0px"]);
  expect(await corners(page, ".page-sheet")).toBe(0);
});
