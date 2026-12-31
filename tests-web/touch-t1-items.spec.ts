import { expect, type Locator, type Page, test } from "@playwright/test";
import { closeSettings, openSettings } from "../tests/helpers/settings";
import { create, createHere } from "../tests/pages-helpers";
import { finger } from "./finger";
import { IPAD, isWebKit, item, menu, middle } from "./touchPage";

// T1: what stands in a menu or a list acts by touch, once, whether or not the browser makes a click of a tap whose
// `pointerdown` was prevented (WebKit bug 195839 says that Safari does; Playwright's WebKit does not).

test.use({ hasTouch: true, viewport: IPAD, screen: IPAD, actionTimeout: 10000 });

const projects = (page: Page) => page.locator(".project-row .outline-title").allTextContents();
const first = (page: Page) => page.locator(".project-row").first();
/** The middle of what a menu shows, once it stands still. */
async function still(where: Locator) {
  await expect(where).toBeVisible();
  await where.page().waitForTimeout(300);
  return middle(where);
}
async function threeProjects(page: Page) {
  await create(page, "Alpha");
  for (const title of ["Beta", "Gamma"]) {
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await createHere(page, title);
  }
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".project-row")).toHaveCount(3);
}

for (const clicks of [true, false]) test.describe(clicks ? "with the browser's click" : "without the browser's click", () => {
  for (const pen of [false, true]) test(`a hold menu's items, its second menu and its colour squares act once: ${pen ? "pen" : "finger"}`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: "color" })));
    await threeProjects(page);
    const [a, b, c] = await projects(page);
    const f = await finger(page, { clicks, pen });
    await page.getByRole("button", { name: "New folder", exact: true }).click();
    await page.keyboard.type("Essays");
    await page.keyboard.press("Enter");
    const essays = page.locator(".folder-row", { hasText: "Essays" });
    await expect(essays).toBeVisible();
    const at = async () => still(first(page).locator(".outline-title"));
    await f.hold(...await at());
    await f.up();
    await f.tap(...await still(item(page, "Move down")));
    await expect.poll(() => projects(page)).toEqual([b, a, c]);
    await expect(menu(page)).toHaveCount(0);
    await page.waitForTimeout(400);
    expect(await projects(page)).toEqual([b, a, c]); // once
    // The second menu opens under the finger, and the same tap does not press it too.
    await f.hold(...await at());
    await f.up();
    await f.tap(...await still(item(page, "Move to folder…")));
    const second = page.getByRole("menu", { name: `Move ${b} to` });
    await expect(second).toBeVisible();
    await page.waitForTimeout(400);
    await expect(second).toBeVisible();
    expect(await page.locator('.project-row[data-container="root"]').count()).toBe(3);
    await f.tap(...await still(second.getByRole("menuitem", { name: "Essays" })));
    await expect(menu(page)).toHaveCount(0);
    await expect(page.locator('.project-row[data-container="root"]')).toHaveCount(2);

    await first(page).locator(".outline-open").click();
    const head = page.locator('[data-group="manuscript"] .group-title');
    await f.hold(...await middle(head));
    await f.up();
    await f.tap(...await still(menu(page).locator(".context-menu-swatch").nth(5)));
    await expect(menu(page)).toHaveCount(0);
    await f.hold(...await middle(head));
    await f.up();
    await expect(menu(page).locator(".context-menu-swatch").nth(5)).toHaveAttribute("aria-checked", "true");
  });

  test("the sort menu and a list in Settings", async ({ page }) => {
    await threeProjects(page);
    const f = await finger(page, { clicks });
    const sort = page.getByRole("button", { name: "Sort projects", exact: true });
    await f.tap(...await middle(sort));
    for (const name of ["Words", "Name"]) { // it stays open for more than one choice
      await f.tap(...await still(page.getByRole("menuitemradio", { name, exact: true })));
      await expect(sort).toHaveText(name);
    }
    await page.keyboard.press("Escape");
    const settings = await openSettings(page, "Appearance");
    const size = settings.getByRole("button", { name: "Interface text size", exact: true });
    await size.scrollIntoViewIfNeeded();
    await f.tap(...await middle(size));
    await f.tap(...await still(page.getByRole("option", { name: "Largest", exact: true })));
    await expect(size).toHaveText("Largest");
    await page.waitForTimeout(300);
    await expect(size).toHaveAttribute("aria-expanded", "false");
    await closeSettings(page);
  });

  test("a finger that slides off an item, and one that scrolls a long menu, press nothing", async ({ page }) => {
    await threeProjects(page);
    const before = await projects(page);
    const f = await finger(page, { clicks });
    await f.hold(...await middle(first(page), -200));
    await f.up();
    const [x, y] = await still(item(page, "Move down"));
    await f.down(x, y);
    await f.slide(x + 400, y + 6);
    await f.up();
    await page.waitForTimeout(400);
    expect(await projects(page)).toEqual(before);
    if (!clicks) { // a slip onto the next item, too short for a scroll; where a browser's own click would go is its affair
      const box = (await item(page, "Move down").boundingBox())!;
      await f.down(x, box.y + box.height - 3);
      await f.slide(x, box.y + box.height + 4, 2);
      await f.up();
      await page.waitForTimeout(400);
      await expect(menu(page)).toBeVisible();
      expect(await projects(page)).toEqual(before);
    }
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);

    const [, under] = await middle(first(page));
    await page.setViewportSize({ width: 1194, height: Math.round(under + 20) });
    await f.hold(...await middle(first(page), -200));
    await f.up();
    const [, top] = await still(item(page, "Pin to top"));
    expect(await menu(page).evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(10);
    await f.down(x, top);
    await f.slide(x, top - 50, 12);
    await f.up();
    await page.waitForTimeout(400);
    await expect(menu(page)).toBeVisible();
    expect(await projects(page)).toEqual(before);
    if (!isWebKit(page)) expect(await menu(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(5);
  });
});

test("a finger that goes far and lifts on the same item presses nothing, also when the browser sees no scroll in it", async ({ page }) => {
  await threeProjects(page);
  const before = await projects(page);
  await page.addStyleTag({ content: ".context-menu { touch-action: none; }" }); // so no `pointercancel` comes
  const f = await finger(page);
  await f.hold(...await middle(first(page), -200));
  await f.up();
  const [x, y] = await still(item(page, "Move down"));
  await f.down(x - 30, y);
  await f.slide(x + 30, y);
  await f.up();
  await page.waitForTimeout(400);
  await expect(menu(page)).toBeVisible();
  expect(await projects(page)).toEqual(before);
});

test("a touch that only stops a gliding menu presses nothing", async ({ page }) => {
  test.skip(isWebKit(page), "Only real touches glide");
  await threeProjects(page);
  const before = await projects(page);
  await page.addStyleTag({ content: ".context-menu { max-height: 110px !important; overflow: auto !important; }" });
  const f = await finger(page, { clicks: false }); // Chromium's own click comes here; Safari's does not
  await f.hold(...await middle(page.locator(".project-row").nth(1), -200)); // its "Move up" can be pressed
  await f.up();
  const [x, y] = await still(menu(page));
  await page.evaluate(() => window.addEventListener("touchstart", (e) => { document.body.dataset.stoppable = String(e.cancelable); }, true));
  await f.down(x, y + 35);
  for (let i = 1; i <= 5; i++) { await f.slide(x, y + 35 - 13 * i, 1); await page.waitForTimeout(8); }
  await f.up();
  await page.waitForTimeout(20);
  await f.tap(x, y);
  await expect(page.locator("body")).toHaveAttribute("data-stoppable", "false"); // it did still glide
  await page.waitForTimeout(400);
  await expect(menu(page)).toBeVisible();
  expect(await projects(page)).toEqual(before);
});

test("the engine's own tap: a hold menu, the sort menu, the command palette, and buttons that keep the words selected", async ({ page }) => {
  await threeProjects(page);
  const [a, b, c] = await projects(page);
  const f = await finger(page);
  await f.hold(...await middle(first(page), -200));
  await f.up();
  await page.touchscreen.tap(...await still(item(page, "Move down")));
  await expect.poll(() => projects(page)).toEqual([b, a, c]);
  const sort = page.getByRole("button", { name: "Sort projects", exact: true });
  await page.touchscreen.tap(...await middle(sort));
  await page.touchscreen.tap(...await still(page.getByRole("menuitemradio", { name: "Words", exact: true })));
  await expect(sort).toHaveText("Words");
  await page.keyboard.press("Escape");

  await first(page).locator(".outline-open").click();
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.type("one two one");
  // These prevent `mousedown` only, and always worked.
  await page.keyboard.press("Meta+f");
  const find = page.locator(".find-bar");
  await find.getByRole("textbox").first().fill("one");
  await expect(find).toContainText("1 of 2");
  await page.touchscreen.tap(...await middle(find.getByRole("button", { name: /next/i })));
  await expect(find).toContainText("2 of 2");
  await page.keyboard.press("Escape");
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await page.getByRole("combobox", { name: "Search commands" }).fill("settings");
  await page.touchscreen.tap(...await still(palette.getByRole("option").first()));
  await expect(palette).toHaveCount(0);
});
