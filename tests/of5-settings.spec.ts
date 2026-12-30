import { test, expect, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";
import { cssColour } from "./helpers/colour";

// OF5 (owner fixes 2026-11-11): the Add font row (project Settings) and Remove (the Projects page's Settings).

async function openProjectSettings(page: Page) {
  await page.setViewportSize({ width: 1200, height: 900 });
  await create(page, "OF5 settings");
  await openSettings(page, "Appearance");
}

async function openDialogSettings(page: Page) {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/");
  await openSettings(page, "Appearance");
}

const box = async (locator: Locator) => (await locator.boundingBox())!;

async function expectSharedRow(page: Page, where: string) {
  const addButton = page.getByRole("button", { name: "Add font..." });
  const menu = page.locator(".appearance-fonts__menu .dropdown-button");
  const b = await box(addButton);
  const m = await box(menu);
  expect(Math.abs(b.y + b.height / 2 - (m.y + m.height / 2)), `${where}: vertical centres`).toBeLessThanOrEqual(4);
  expect(b.x, `${where}: Add font is to the right of the dropdown`).toBeGreaterThanOrEqual(m.x + m.width);
  // Owner, 2026-12-30: the row starts and ends where the dropdowns under it do, in one column and in two.
  for (const width of [1200, 1500, 1800, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    const [font, add, size] = [await box(menu), await box(addButton), await box(page.getByRole("button", { name: "Interface text size", exact: true }))];
    expect(Math.abs(font.x - size.x), `${where} at ${width}: left edge`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(add.x + add.width - size.x - size.width), `${where} at ${width}: right edge`).toBeLessThanOrEqual(0.5);
  }
}

test("Add font sits on the Interface font row, to its right, in the project Settings", async ({ page }) => {
  await openProjectSettings(page);
  await expectSharedRow(page, "project Settings");
});

test("project Settings shows exactly one rule between the tab strip and the first heading", async ({ page }) => {
  await openProjectSettings(page);
  const result = await page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>(".project-settings .settings-nav")!;
    const heading = document.querySelector<HTMLElement>(".project-settings .settings-panel .settings-section h2")!;
    const navRect = nav.getBoundingClientRect();
    const headRect = heading.getBoundingClientRect();
    const lines: string[] = [];
    const visibleRule = (style: CSSStyleDeclaration, side: "Top" | "Bottom") =>
      parseFloat(style[`border${side}Width` as "borderTopWidth"]) > 0 && style[`border${side}Style` as "borderTopStyle"] !== "none" &&
      style[`border${side}Color` as "borderTopColor"] !== "rgba(0, 0, 0, 0)";
    const navStyle = getComputedStyle(nav);
    if (visibleRule(navStyle, "Bottom")) lines.push(`strip bottom at ${navRect.bottom.toFixed(1)}`);
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(".project-settings *"))) {
      const r = el.getBoundingClientRect();
      if (r.top < navRect.bottom - 1 || r.top > headRect.top) continue;
      const style = getComputedStyle(el);
      if (visibleRule(style, "Top")) lines.push(`${el.tagName.toLowerCase()}.${String(el.className)} top at ${r.top.toFixed(1)}`);
    }
    return { lines, gap: headRect.top - navRect.bottom };
  });
  expect(result.lines, `rules between the strip and General (gap ${result.gap.toFixed(1)}px)`).toHaveLength(1);
});

async function expectRemoveIsDanger(page: Page, where: string) {
  await page.locator('input[type="file"][accept=".ttf,.otf"]').setInputFiles("/System/Library/Fonts/Supplemental/Trebuchet MS.ttf");
  const remove = page.getByRole("button", { name: "Remove", exact: true });
  await expect(remove).toBeVisible();
  const danger = await cssColour(page, "var(--danger)");
  const colour = () => remove.evaluate((element) => getComputedStyle(element).color);
  expect(await colour(), `${where}: Remove at rest`).toBe(danger);
  await remove.hover();
  expect(await colour(), `${where}: Remove on hover`).toBe(danger);
  await remove.focus();
  expect(await colour(), `${where}: Remove on focus`).toBe(danger);
}

test("Remove font button is the danger colour", async ({ page }) => {
  await openDialogSettings(page);
  await expectRemoveIsDanger(page, "Projects dialog");
});
