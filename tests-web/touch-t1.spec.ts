import { expect, type Locator, type Page, test } from "@playwright/test";
import { setRulerBox } from "../tests/helpers/documentSetup";
import { openList, openSettings } from "../tests/helpers/settings";
import { create, createHere } from "../tests/pages-helpers";
import { finger } from "./finger";

// T1: menus, reordering and dividers by finger on an iPad. Chromium gets real touches, WebKit a stand-in for Safari's
// (finger.ts says which). Set PW_BROWSER=webkit for the same cases in WebKit. Neither is an iPad.

const IPAD = { width: 1180, height: 820 };
test.use({ hasTouch: true, viewport: IPAD, screen: IPAD, actionTimeout: 10000 });

const menu = (page: Page) => page.locator(".context-menu:not([data-state=closing])");
const item = (page: Page, name: string | RegExp) => menu(page).getByRole("menuitem", { name });
const row = (page: Page, title: string) => page.locator(".entry-row", { hasText: title });
const sections = (page: Page) => page.locator('[data-group="manuscript"] .entry-main').allTextContents();
const shown = (page: Page) => page.locator('[data-group="manuscript"] .entry-row.selected .entry-main').textContent();
async function middle(where: Locator, dx = 0) {
  const box = (await where.boundingBox())!;
  return [box.x + box.width / 2 + dx, box.y + box.height / 2] as const;
}

/** A project with the sections Opening, One, Two and so on; the last is open. */
async function withSections(page: Page, titles: string[]) {
  await create(page, "Tides");
  for (const title of titles) {
    await page.locator('[data-group="manuscript"] .group-heading').hover();
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(row(page, title)).toBeVisible();
  }
  await page.mouse.move(700, 600);
}
/** Counts every `contextmenu` that reaches the page's own handlers, and every menu that opens. */
const countMenus = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { asks: number; menus: number };
  w.asks = w.menus = 0;
  document.addEventListener("contextmenu", () => { w.asks++; }, true);
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) if (n instanceof Element && n.matches(".context-menu")) w.menus++;
  }).observe(document.body, { childList: true, subtree: true });
});
const counted = (page: Page) => page.evaluate(() => {
  const { asks, menus } = window as unknown as { asks: number; menus: number };
  return { asks, menus };
});

test("a hold on a section opens its menu once, letting go presses nothing, and a tap on an item does it", async ({ page }) => {
  await withSections(page, ["One", "Two"]);
  await countMenus(page);
  const f = await finger(page);
  await f.hold(...await middle(row(page, "One")));
  await expect(item(page, "Rename")).toBeVisible();
  await f.up();
  await page.waitForTimeout(400);
  await expect(item(page, "Rename")).toBeVisible();
  expect(await shown(page)).toBe("Two");
  expect(await counted(page)).toEqual({ asks: 1, menus: 1 });
  await f.tap(...await middle(item(page, "Rename")));
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("One");
  await expect(menu(page)).toHaveCount(0);
});

test("a tap still opens a section, and a slow tap on a menu's item still does it", async ({ page }) => {
  await withSections(page, ["One", "Two"]);
  const f = await finger(page);
  await f.tap(...await middle(row(page, "One")));
  await expect.poll(() => shown(page)).toBe("One");
  await f.hold(...await middle(row(page, "Two")));
  await f.up();
  await expect(item(page, "Open").first()).toBeVisible();
  if (page.context().browser()!.browserType().name() === "webkit") { // Chromium makes no click of a long touch
    await f.hold(...await middle(item(page, "Open").first()));
    await f.up();
    await expect.poll(() => shown(page)).toBe("Two");
  }
});

test("a tap outside closes the menu and presses nothing underneath", async ({ page }) => {
  await withSections(page, ["One", "Two"]);
  const f = await finger(page);
  await f.hold(...await middle(row(page, "Two")));
  await f.up();
  await expect(menu(page)).toBeVisible();
  // The section above the menu, which a mouse click would open.
  await f.tap(...await middle(page.locator('[data-group="manuscript"] .entry-row').first()));
  await expect(menu(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await shown(page)).toBe("Two");
  await f.tap(...await middle(page.locator('[data-group="manuscript"] .entry-row').first()));
  await expect.poll(() => shown(page)).not.toBe("Two");
});

test("hold, then move, reorders the sections and puts the menu away; the drop opens nothing", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three"]);
  const before = await sections(page);
  const f = await finger(page);
  await f.hold(...await middle(row(page, "One")));
  await expect(menu(page)).toBeVisible();
  const [x, y] = await middle(row(page, "Three"));
  await f.slide(x, y + 6);
  await expect(menu(page)).toHaveCount(0);
  await expect(page.locator('.entry-row[data-drag-state="lifted"]')).toHaveCount(1);
  await f.up();
  await expect.poll(() => sections(page)).toEqual([before[0], "Two", "Three", "One"]);
  await page.waitForTimeout(300);
  expect(await shown(page)).toBe("Three");
});

test("a swipe over the sections scrolls and never drags", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 420 });
  const titles = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
  await withSections(page, titles);
  const list = page.locator(".sidebar-groups");
  await list.evaluate((el) => { el.scrollTop = 0; });
  const before = await sections(page);
  await page.evaluate(() => {
    const w = window as unknown as { lifted: number };
    w.lifted = 0;
    new MutationObserver(() => { w.lifted += document.querySelectorAll("[data-drag-state]").length; })
      .observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-drag-state"] });
  });
  const f = await finger(page);
  const [x, y] = await middle(row(page, "Four"));
  await f.down(x, y);
  await f.slide(x, y - 90, 12);
  await f.up();
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => (window as unknown as { lifted: number }).lifted)).toBe(0);
  expect(await sections(page)).toEqual(before);
  await expect(menu(page)).toHaveCount(0);
  // Only Chromium scrolls by itself; the stand-in for Safari ends at the pointercancel.
  if (page.context().browser()!.browserType().name() === "chromium")
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(30);
});

test("headers: hold and move changes their order; the colour squares and Move down work by tap", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: "color" })));
  await create(page, "Tides");
  const f = await finger(page);
  const heads = () => page.locator(".sidebar-groups .sidebar-group").evaluateAll((els) => els.map((el) => el.getAttribute("data-group")));
  const head = (id: string) => page.locator(`[data-group="${id}"] .group-title`);
  const before = await heads();
  await f.hold(...await middle(head(before[0]!)));
  await f.up();
  const square = menu(page).locator(".context-menu-swatch").nth(5);
  await f.tap(...await middle(square));
  await expect(menu(page)).toHaveCount(0);
  await f.hold(...await middle(head(before[0]!)));
  await f.up();
  await expect(menu(page).locator(".context-menu-swatch").nth(5)).toHaveAttribute("aria-checked", "true");
  await f.tap(...await middle(item(page, "Move down")));
  await expect.poll(async () => (await heads())[1]).toBe(before[0]);
  await f.hold(...await middle(head(before[1]!)));
  const [x, y] = await middle(head(before[0]!));
  await f.slide(x, y);
  await f.up();
  await expect.poll(heads).toEqual(before);
});

test("project tabs: hold and move changes their order, a swipe does not", async ({ page }) => {
  await create(page, "Alpha");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await createHere(page, "Beta");
  const tabs = () => page.locator(".project-tab > button:first-child").allTextContents();
  const tab = (name: string) => page.locator(".project-tab", { hasText: name });
  const f = await finger(page);
  const [x, y] = await middle(tab("Beta"));
  const [to] = await middle(tab("Alpha"), -20);
  await f.down(x, y);
  await f.slide(to, y);
  await f.up();
  expect(await tabs()).toEqual(["Alpha", "Beta"]);
  await page.waitForTimeout(600); // while a flick still runs, Chromium lets no page keep the next touch
  await f.hold(x, y);
  await f.slide(to, y);
  await f.up();
  await expect.poll(tabs).toEqual(["Beta", "Alpha"]);
});

test("Projects page: hold for the menu with its Select and its second menu, hold and move to reorder, swipe for neither", async ({ page }) => {
  await create(page, "Alpha");
  for (const title of ["Beta", "Gamma"]) {
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await createHere(page, title);
  }
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const names = () => page.locator(".project-row .outline-title").allTextContents();
  const project = (name: string) => page.locator(".project-row", { hasText: name });
  await expect(project("Alpha")).toBeVisible();
  const before = await names();
  expect(before).toHaveLength(3);
  const f = await finger(page);

  const [x, y] = await middle(project(before[0]));
  const [, last] = await middle(project(before[2]));
  await f.down(x, y);
  await f.slide(x, last + 8);
  await expect(page.locator(".outline[data-dragging]")).toHaveCount(0);
  await f.up();
  expect(await names()).toEqual(before);
  await page.waitForTimeout(600); // the flick runs out

  await f.hold(x, y);
  await f.up();
  await f.tap(...await middle(item(page, "Move to folder…")));
  await expect(page.getByRole("menu", { name: `Move ${before[0]} to` })).toBeVisible();
  await f.tap(20, 700);
  await expect(menu(page)).toHaveCount(0);
  await f.hold(x, y);
  await f.up();
  await f.tap(...await middle(item(page, "Select")));
  await expect(page.locator(".outline-row[data-selected]")).toHaveCount(1);
  await f.hold(x, y);
  await f.up();
  await f.tap(...await middle(item(page, "Deselect")));
  await expect(page.locator(".outline-row[data-selected]")).toHaveCount(0);

  await f.hold(x, y);
  await expect(menu(page)).toBeVisible();
  await f.slide(x, last + 8);
  await expect(menu(page)).toHaveCount(0);
  await expect(page.locator(".outline[data-dragging]")).toHaveCount(1);
  await f.up();
  await expect.poll(names).toEqual([before[1], before[2], before[0]]);
  await page.waitForTimeout(300);
  await expect(page.locator(".library")).toBeVisible();
});

test("Projects page columns: hold for the menu, hold and move to reorder, drag the edge to resize, tap to sort", async ({ page }) => {
  await create(page, "Alpha");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const heads = () => page.locator(".outline-heading[data-col]").evaluateAll((els) => els.map((el) => el.getAttribute("data-col")));
  const head = (id: string) => page.locator(`.outline-heading[data-col="${id}"]`);
  await expect(head("name")).toBeVisible();
  const before = await heads();
  const [first, second] = [before[1]!, before[2]!];
  const f = await finger(page);

  await f.hold(...await middle(head(first)));
  await f.up();
  await expect(item(page, "Add column…")).toBeVisible();
  await f.tap(20, 700);
  await expect(menu(page)).toHaveCount(0);

  await f.hold(...await middle(head(first)));
  const [x, y] = await middle(head(second), -8);
  await f.slide(x, y);
  await f.up();
  await expect.poll(heads).toEqual([before[0], second, first, ...before.slice(3)]);

  const wide = (await head(second).boundingBox())!;
  const edge = wide.x + wide.width;
  await f.down(edge - 9, wide.y + wide.height / 2); // beside the 8 px a mouse has
  await f.slide(edge + 41, wide.y + wide.height / 2);
  await f.up();
  await expect.poll(async () => Math.round((await head(second).boundingBox())!.width - wide.width)).toBe(50);

  await f.tap(...await middle(head(second)));
  await expect(head(second)).toHaveAttribute("aria-sort", /.+/);
});

/** Drags from `off` px beside the middle of `handle`, further out than a mouse can take it, by (dx, dy). */
async function drag(f: Awaited<ReturnType<typeof finger>>, handle: Locator, off: [number, number], by: [number, number]) {
  const [x, y] = await middle(handle);
  await f.down(x + off[0], y + off[1]);
  await f.slide(x + off[0] + by[0], y + off[1] + by[1]);
  await f.up();
}
const value = async (handle: Locator) => Number(await handle.getAttribute("aria-valuenow"));

test("the rulers follow the finger", async ({ page }) => {
  await create(page, "Tides");
  await setRulerBox(page, "rulerTop", true);
  await setRulerBox(page, "rulerSide", true);
  const f = await finger(page);
  const left = page.locator(".ruler-margin-marker--left").first();
  const was = await value(left);
  await drag(f, left, [-12, 0], [30, 0]);
  await expect.poll(() => value(left)).toBeGreaterThan(was + 10);
  const top = page.locator(".side-ruler-marker--top").first();
  const before = await value(top);
  await drag(f, top, [0, 14], [0, 30]);
  await expect.poll(() => value(top)).toBeGreaterThan(before + 10);
});

test("the edges of the sidebar and the research panel follow the finger", async ({ page }) => {
  // Wider than an iPad, where the open panel puts the sidebar away: here both edges can be had in one go.
  await page.setViewportSize({ width: 1440, height: 1024 });
  await create(page, "Tides");
  const f = await finger(page);
  const sidebar = page.locator(".sidebar-resize");
  const was = await value(sidebar);
  await drag(f, sidebar, [10, 0], [30, 0]);
  await expect.poll(() => value(sidebar)).toBe(was + 30);

  await page.locator('[data-group="research"] .group-title').click();
  const panel = page.locator(".aside-resizer");
  await expect(panel).toHaveCount(1);
  await page.waitForTimeout(600); // the panel slides in
  const wide = await value(panel);
  await drag(f, panel, [-9, 0], [-20, 0]);
  await expect.poll(() => value(panel)).toBe(wide + 20);
});

test("the split view's divider follows the finger", async ({ page }) => {
  await withSections(page, ["One"]);
  const f = await finger(page);
  await f.hold(...await middle(row(page, "Opening")));
  await f.up();
  await f.tap(...await middle(item(page, "Open beside")));
  const split = page.locator(".split-divider");
  await expect(split).toHaveCount(1);
  await page.waitForTimeout(600);
  const at = await value(split);
  await drag(f, split, [9, 0], [80, 0]);
  await expect.poll(() => value(split)).toBeGreaterThan(at + 3);
});

test("the history slider follows the finger", async ({ page }) => {
  await create(page, "Tides");
  const editor = page.getByRole("textbox", { name: /^Writing editor/ }).first();
  for (const text of ["First words", "Second words", "Third words"]) {
    await editor.fill(text);
    await expect(page.locator(".save-status")).toHaveText("Saved");
  }
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: "Recovery history" }).click();
  const slider = page.getByRole("slider", { name: "Slide through your automatic saves" });
  await expect(slider).toBeVisible();
  const last = Number(await slider.getAttribute("aria-valuemax"));
  expect(last).toBeGreaterThan(0);
  const box = (await slider.boundingBox())!;
  const f = await finger(page);
  await f.down(box.x + box.width - 14, box.y + box.height / 2);
  await f.slide(box.x + 14, box.y + box.height / 2);
  await f.up();
  await expect(slider).toHaveAttribute("aria-valuenow", "0");
});

test("the toolbar's list in Settings: hold and move reorders, a swipe does not, a tap still ticks", async ({ page }) => {
  await create(page, "Tides");
  await openSettings(page, "Writing");
  await openList(page, "toolbar.order");
  const list = page.locator("[data-toolbar-setting-group]");
  await expect(list.first()).toBeVisible();
  await list.first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const ids = () => list.evaluateAll((els) => els.map((el) => el.getAttribute("data-toolbar-setting-group")));
  const before = await ids();
  const f = await finger(page);
  const [x, y] = await middle(list.nth(0));
  const [, to] = await middle(list.nth(2));
  await f.down(x, y);
  await f.slide(x, to - 4);
  await f.up();
  expect(await ids()).toEqual(before);
  await page.waitForTimeout(600);
  await list.first().scrollIntoViewIfNeeded();
  const [, y2] = await middle(list.nth(0));
  await f.hold(x, y2);
  await f.slide(x, y2 + to - 4 - y);
  await f.up();
  await expect.poll(ids).toEqual([before[1], before[2], before[0], ...before.slice(3)]);
  const box = list.nth(1).locator("input");
  const ticked = await box.isChecked();
  await f.tap(...await middle(box));
  await expect(box).toBeChecked({ checked: !ticked });
});

test("the writing keeps the system's own hold", async ({ page }) => {
  await create(page, "Tides");
  const editor = page.getByRole("textbox", { name: /^Writing editor/ }).first();
  await editor.click();
  await page.keyboard.type("A line of writing");
  await page.evaluate(() => {
    const w = window as unknown as { ours: number };
    w.ours = 0;
    window.addEventListener("contextmenu", (e) => { if (!e.isTrusted) w.ours++; }, true);
  });
  const f = await finger(page);
  const box = (await editor.locator("p").first().boundingBox())!;
  await f.hold(box.x + 20, box.y + box.height / 2);
  await f.up();
  expect(await page.evaluate(() => (window as unknown as { ours: number }).ours)).toBe(0);
});

test("a mouse is as it was: it drags at once, and a long press opens no menu and still clicks", async ({ page }) => {
  await withSections(page, ["One", "Two"]);
  const before = await sections(page);
  const [x, y] = await middle(row(page, "One"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await expect(menu(page)).toHaveCount(0);
  await page.mouse.up();
  await expect.poll(() => shown(page)).toBe("One");
  await page.mouse.down();
  await page.mouse.move(x, y + 8, { steps: 2 });
  await expect(page.locator('.entry-row[data-drag-state="lifted"]')).toHaveCount(1);
  await page.mouse.move(x, (await middle(row(page, "Two")))[1] + 6, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => sections(page)).toEqual([before[0], "Two", "One"]);
});
