import { expect, type Page, test } from "@playwright/test";
import { png } from "../tests/helpers/png";
import { openList, openSettings } from "../tests/helpers/settings";
import { insertAction } from "../tests/helpers/toolbarMenus";
import { create, createHere } from "../tests/pages-helpers";
import { finger } from "./finger";
import { counted, countMenus, IPAD, isWebKit, item, menu, middle, row, sections, UPRIGHT, withSections } from "./touchPage";

// T1: a gesture belongs to the finger, pen or mouse that began it, and only its clean release saves. A second finger, a
// palm, a cancelled touch, or a page that moves underneath changes nothing. As in touch-t1.spec.ts, none of it is an iPad.

test.use({ hasTouch: true, viewport: IPAD, screen: IPAD, actionTimeout: 10000 });

const lifted = (page: Page) => page.locator("[data-drag-state=lifted]");
const list = (page: Page) => page.locator(".sidebar-groups");
const NINE = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
async function threeProjects(page: Page) {
  await create(page, "Alpha");
  for (const title of ["Beta", "Gamma"]) {
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await createHere(page, title);
  }
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".project-row")).toHaveCount(3);
}
const projects = (page: Page) => page.locator(".project-row .outline-title").allTextContents();
const headings = (page: Page) => page.locator(".outline-heading[data-col]").evaluateAll((els) => els.map((el) => el.getAttribute("data-col")));

test("a second finger neither ends nor saves the first one's drag", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three", "Four"]);
  const before = await sections(page);
  const f = await finger(page);
  const [x, y] = await middle(row(page, "One"));
  const [, y3] = await middle(row(page, "Three"));
  const other = await middle(row(page, "Four"));
  await f.hold(x, y);
  await f.slide(x, y3 + 6);
  await expect(lifted(page)).toHaveCount(1);
  await f.second.down(...other);
  await f.second.up();
  await page.waitForTimeout(300);
  expect(await sections(page)).toEqual(before);
  await expect(lifted(page)).toHaveCount(1);
  await f.slide(x, y - 4); // back to where it began
  await f.up();
  await page.waitForTimeout(300);
  expect(await sections(page)).toEqual(before);
  await expect(lifted(page)).toHaveCount(0);
});

test("two fingers that rest on two sections open no menu", async ({ page }) => {
  await withSections(page, ["One", "Two"]);
  const f = await finger(page);
  await f.down(...await middle(row(page, "One")));
  await f.second.down(...await middle(row(page, "Two")));
  await page.waitForTimeout(800);
  await expect(menu(page)).toHaveCount(0);
  await f.second.up();
  await f.up();
});

test("a pen drags a section and a column heading out from under the menu it opened", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three"]);
  const before = await sections(page);
  const pen = await finger(page, { pen: true });
  await pen.hold(...await middle(row(page, "One")));
  await expect(menu(page)).toBeVisible();
  const [x, y] = await middle(row(page, "Three"));
  await pen.slide(x, y + 6);
  await expect(menu(page)).toHaveCount(0);
  await expect(lifted(page)).toHaveCount(1);
  await pen.up();
  await expect.poll(() => sections(page)).toEqual([before[0], "Two", "Three", "One"]);

  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".project-row")).toHaveCount(1);
  const heads = await headings(page);
  const head = (id: string) => page.locator(`.outline-heading[data-col="${id}"]`);
  await pen.hold(...await middle(head(heads[1]!)));
  await expect(menu(page)).toBeVisible();
  await pen.slide(...await middle(head(heads[2]!), -8));
  await expect(menu(page)).toHaveCount(0);
  await pen.up();
  await expect.poll(() => headings(page)).toEqual([heads[0], heads[2], heads[1], ...heads.slice(3)]);
});

for (const standIn of [true, false]) {
  test(`a pen that hovers starts, moves, ends and cancels nothing${standIn ? "" : " (Chromium's own pen)"}`, async ({ page }) => {
    test.skip(!standIn && isWebKit(page));
    await withSections(page, ["One", "Two", "Three", "Four"]);
    const before = await sections(page);
    const pen = await finger(page, { pen: true, standIn });
    const [x, y] = await middle(row(page, "One"));
    const [, y2] = await middle(row(page, "Two"));
    const [, y4] = await middle(row(page, "Four"));
    // Under the trackpad's number (1), and under the one its own touch has here (90).
    const hover = async (from: number, to: number) => {
      for (const id of [1, 90]) for (let i = 0; i <= 5; i++) await pen.hover(x, from + ((to - from) * i) / 5, id);
    };
    // Before, and long enough for a hold.
    await hover(y4, y);
    await page.waitForTimeout(700);
    await expect(menu(page)).toHaveCount(0);
    // During the hold, and during the drag. Chromium has one pen, which cannot do both.
    await pen.down(x, y);
    if (standIn) await hover(y, y4);
    await page.waitForTimeout(700);
    await expect(menu(page)).toBeVisible();
    if (standIn) await hover(y, y4);
    await expect(lifted(page)).toHaveCount(0);
    await expect(menu(page)).toBeVisible();
    await pen.slide(x, y2 + 6);
    await expect(lifted(page)).toHaveCount(1);
    const drawn = await lifted(page).getAttribute("style");
    if (standIn) await hover(y2, y4);
    await expect(lifted(page)).toHaveCount(1);
    expect(await lifted(page).getAttribute("style")).toBe(drawn);
    await pen.up();
    const after = [before[0], "Two", "Three", "One", "Four"];
    await expect.poll(() => sections(page)).toEqual(after);
    // After the lift.
    await hover(y2, y4);
    await page.waitForTimeout(300);
    expect(await sections(page)).toEqual(after);
    await expect(lifted(page)).toHaveCount(0);
    // Beside a finger, on the Projects page.
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    for (const title of ["Beta", "Gamma"]) {
      await createHere(page, title);
      await page.getByRole("button", { name: "Projects", exact: true }).click();
    }
    await expect(page.locator(".project-row")).toHaveCount(3);
    const names = await projects(page);
    const [px, py] = await middle(page.locator(".project-row").nth(0), -200);
    const [, last] = await middle(page.locator(".project-row").nth(2));
    const f = await finger(page, { standIn });
    await f.hold(px, py);
    await f.slide(px, last + 8);
    if (standIn) await pen.hover(px, py);
    await expect(page.locator(".outline[data-dragging]")).toHaveCount(1);
    await f.up();
    await expect.poll(() => projects(page)).toEqual([names[1], names[2], names[0]]);
  });
}

test("a palm beside the pen takes nothing from it: sections", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three", "Four"]);
  const before = await sections(page);
  const pen = await finger(page, { pen: true });
  const palm = await finger(page);
  const [x, y] = await middle(row(page, "One"));
  const [, y3] = await middle(row(page, "Three"));
  // The palm comes down with the pen, on another row, before the hold.
  await pen.down(x, y);
  await palm.down(...await middle(row(page, "Four")));
  await page.waitForTimeout(700);
  await pen.slide(x, y3 + 6);
  await expect(lifted(page)).toContainText("One");
  await palm.up();
  await expect(lifted(page)).toContainText("One");
  await pen.slide(x, y - 4);
  await pen.up();
  await page.waitForTimeout(300);
  expect(await sections(page)).toEqual(before);
});

test("a pen that lands beside a resting palm still drags, also when the palm rests on a divider", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three"]);
  const before = await sections(page);
  const pen = await finger(page, { pen: true, standIn: true });
  const palm = await finger(page, { standIn: true });
  const drag = async (title: string, to: string) => {
    await pen.hold(...await middle(row(page, title)));
    const [x, y] = await middle(row(page, to));
    await pen.slide(x, y + 6);
    await expect(lifted(page)).toHaveCount(1);
    await pen.up();
  };
  await palm.down(700, 700);
  await drag("One", "Three");
  await expect.poll(() => sections(page)).toEqual([before[0], "Two", "Three", "One"]);
  await palm.up();
  const [x] = await middle(page.locator(".sidebar-resize"));
  await palm.down(x, 700);
  await drag("Two", "One");
  await expect.poll(() => sections(page)).toEqual([before[0], "Three", "One", "Two"]);
  await palm.up();
});

// A press whose end never reaches the page may not switch the others off for good.
test("after a pen that never lifted, a finger holds, drags and taps outside as ever", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three"]);
  const before = await sections(page);
  const pen = await finger(page, { pen: true, standIn: true });
  const f = await finger(page);
  const lose = async () => { await pen.down(700, 700); await pen.lost(); };
  await lose();
  await f.hold(...await middle(row(page, "One")));
  await expect(menu(page)).toBeVisible();
  await f.up();
  await page.keyboard.press("Escape");
  await lose();
  await f.hold(...await middle(row(page, "One")));
  const [x, y] = await middle(row(page, "Three"));
  await f.slide(x, y + 6);
  await f.up();
  await expect.poll(() => sections(page)).toEqual([before[0], "Two", "Three", "One"]);
  const health = page.locator(".health-popover:not([data-state=closing])");
  await page.waitForTimeout(600);
  await f.tap(...await middle(page.locator(".save-status")));
  await expect(health).toBeVisible();
  await lose();
  await f.tap(700, 700);
  await expect(health).toHaveCount(0);
});

for (const end of ["the glass is empty", "the window loses the focus", "the page is hidden"]) {
  test(`a finger that never lifted from a divider gives the trackpad back when ${end}`, async ({ page }) => {
    await withSections(page, ["One", "Two", "Three"]);
    const before = await sections(page);
    const f = await finger(page, { standIn: true });
    const divider = page.locator(".sidebar-resize");
    const wide = await divider.getAttribute("aria-valuenow");
    const [dx, dy] = await middle(divider);
    await f.down(dx, dy);
    await f.slide(dx + 30, dy);
    if (end === "the glass is empty") await f.unheard();
    else {
      await f.lost();
      await page.evaluate((hidden) => {
        if (!hidden) { window.dispatchEvent(new FocusEvent("blur")); return; }
        Object.defineProperty(document, "hidden", { value: true, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        delete (document as { hidden?: boolean }).hidden;
      }, end === "the page is hidden");
    }
    await expect(divider).toHaveAttribute("aria-valuenow", wide!); // not a clean lift, so nothing is kept
    const [x, y] = await middle(row(page, "One"));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, (await middle(row(page, "Three")))[1] + 6, { steps: 6 });
    await expect(lifted(page)).toHaveCount(1);
    await page.mouse.up();
    await expect.poll(() => sections(page)).toEqual([before[0], "Two", "Three", "One"]);
  });
}

test("a palm beside the pen takes nothing from it: projects", async ({ page }) => {
  await threeProjects(page);
  const before = await projects(page);
  const pen = await finger(page, { pen: true });
  const palm = await finger(page);
  const rows = page.locator(".project-row");
  const [x, y] = await middle(rows.nth(0), -200);
  const [, last] = await middle(rows.nth(2));
  await pen.hold(x, y);
  await pen.slide(x, last + 8);
  await expect(page.locator(".outline[data-dragging]")).toHaveCount(1);
  await palm.down(900, 780);
  await pen.slide(x, y - 2);
  await pen.up();
  await page.waitForTimeout(300);
  expect(await projects(page)).toEqual(before);
  await palm.up();
  // The pen is free again.
  await pen.hold(x, y);
  await pen.slide(x, last + 8);
  await pen.up();
  await expect.poll(() => projects(page)).toEqual([before[1], before[2], before[0]]);
});

test("a finger takes nothing from a mouse that drags", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three", "Four"]);
  const before = await sections(page);
  const f = await finger(page);
  const [x, y] = await middle(row(page, "One"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, (await middle(row(page, "Two")))[1] + 6, { steps: 6 });
  await expect(lifted(page)).toHaveCount(1);
  await f.tap(...await middle(row(page, "Four")));
  await expect(lifted(page)).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => sections(page)).toEqual([before[0], "Two", "Three", "One", "Four"]);
});

test("a pen that hovers takes nothing from a trackpad that drags", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three", "Four"]);
  const before = await sections(page);
  const pen = await finger(page, { pen: true, standIn: true });
  const [x, y] = await middle(row(page, "One"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, (await middle(row(page, "Two")))[1] + 6, { steps: 6 });
  await expect(lifted(page)).toHaveCount(1);
  const [, y1] = await middle(lifted(page));
  await pen.hover(x, y1);
  await page.waitForTimeout(100);
  await expect(lifted(page)).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => sections(page)).toEqual([before[0], "Two", "Three", "One", "Four"]);
});

test("a cancelled touch on a list saves nothing", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three"]);
  const before = await sections(page);
  const f = await finger(page);
  await f.hold(...await middle(row(page, "One")));
  const [x, y] = await middle(row(page, "Three"));
  await f.slide(x, y + 6);
  await expect(lifted(page)).toHaveCount(1);
  await f.cancel();
  await page.waitForTimeout(300);
  await expect(lifted(page)).toHaveCount(0);
  expect(await sections(page)).toEqual(before);
});

test("a cancelled touch on a picture's corner puts the old size back", async ({ page }) => {
  await create(page, "Pic");
  await page.getByRole("textbox", { name: /^Writing editor/ }).first().click();
  await page.keyboard.type("Before.");
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: "f.png", mimeType: "image/png", buffer: png(400, 200, (x) => (x < 200 ? [70, 110, 160] : [200, 150, 80])) });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await alt.fill("x");
  await alt.press("Enter");
  const image = page.locator("figure.doc-image img");
  await image.click();
  const width = async () => Math.round((await image.boundingBox())!.width);
  const was = await width();
  const f = await finger(page);
  const corner = page.locator(".doc-image-handle-se");
  // T2's rule (image-handles.css), until it is here: a finger on the bare 10 px lands on the caption beside them.
  await page.addStyleTag({ content: ".ProseMirror figure.doc-image .doc-image-handle::after { content: ''; position: absolute; inset: -16px; }" });
  let [x, y] = await middle(corner);
  await f.down(x, y);
  await f.slide(x - 50, y);
  await f.up();
  await expect.poll(width).toBe(was - 100);
  [x, y] = await middle(corner);
  await f.down(x, y);
  await f.slide(x - 50, y);
  await expect.poll(width).toBe(was - 200);
  await f.cancel();
  await page.waitForTimeout(300);
  expect(await width()).toBe(was - 100);
});

test("a list that moves away during the hold is not dragged", async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 420 });
  await withSections(page, NINE);
  await list(page).evaluate((el) => { el.scrollTop = 9999; });
  const before = await sections(page);
  const f = await finger(page);
  const [x, y] = await middle(row(page, "Eight"));
  await f.hold(x, y);
  await list(page).evaluate((el) => { el.scrollTop -= 90; });
  await f.slide(x, y - 40);
  await expect(lifted(page)).toHaveCount(0);
  await f.up();
  await page.waitForTimeout(300);
  expect(await sections(page)).toEqual(before);
});

test("a window that changes its size ends the hold and the drag", async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 420 });
  await withSections(page, NINE);
  await list(page).evaluate((el) => { el.scrollTop = 9999; });
  const before = await sections(page);
  const f = await finger(page);
  let [x, y] = await middle(row(page, "Eight"));
  await f.hold(x, y);
  await page.setViewportSize({ width: 1194, height: 640 });
  await page.waitForTimeout(300);
  await f.slide(x, y + 14, 4);
  await expect(lifted(page)).toHaveCount(0);
  await f.up();
  await page.waitForTimeout(600);
  expect(await sections(page)).toEqual(before);

  // In the middle of a drag, and by its width alone, so that no row moves.
  [x, y] = await middle(row(page, "Two"));
  await f.hold(x, y);
  await f.slide(x, (await middle(row(page, "Four")))[1] + 6);
  await expect(lifted(page)).toHaveCount(1);
  await page.setViewportSize({ width: 1184, height: 640 });
  await expect(lifted(page)).toHaveCount(0);
  await f.up();
  await page.waitForTimeout(300);
  expect(await sections(page)).toEqual(before);
});

test("a list that scrolls during the drag: the row lands where the finger is, and nowhere if it never moved again", async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 420 });
  await withSections(page, NINE);
  await list(page).evaluate((el) => { el.scrollTop = 0; });
  const before = await sections(page);
  const f = await finger(page);
  const [x, y] = await middle(row(page, "One"));
  const step = (await middle(row(page, "Two")))[1] - y;
  await f.hold(x, y);
  await f.slide(x, y + step + 6);
  await expect(lifted(page)).toHaveCount(1);
  await list(page).evaluate((el, by) => { el.scrollTop += by; }, 2 * step);
  await f.up();
  await page.waitForTimeout(600);
  expect(await sections(page)).toEqual(before);

  await list(page).evaluate((el) => { el.scrollTop = 0; });
  await f.hold(x, y);
  await f.slide(x, y + step + 6);
  await list(page).evaluate((el, by) => { el.scrollTop += by; }, 2 * step);
  await f.slide(x, y + step + 8, 2);
  await f.up();
  // One and a bit by the finger and two by the list: past Four. A row dragged down lands one beyond it, as with a mouse.
  await expect.poll(() => sections(page)).toEqual([before[0], "Two", "Three", "Four", "Five", "One", ...NINE.slice(5)]);
});

test("a list redrawn in another order during the drag is not reordered by the finger", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three", "Four"]);
  const before = await sections(page);
  const f = await finger(page);
  const [x, y] = await middle(row(page, "One"));
  await f.hold(x, y);
  await f.slide(x, (await middle(row(page, "Two")))[1] + 6);
  await expect(lifted(page)).toHaveCount(1);
  // A keyboard beside the iPad moves Four up one.
  await row(page, "Four").locator(".entry-main").evaluate((el) => (el as HTMLElement).focus());
  await page.keyboard.press("Alt+ArrowUp");
  await f.up();
  await page.waitForTimeout(300);
  expect(await sections(page)).toEqual([before[0], "One", "Two", "Four", "Three"]);
});

test("a page that slides under a finger at rest is no move of the finger", async ({ page }) => {
  await withSections(page, ["One", "Two", "Three", "Four"]);
  const before = await sections(page);
  const f = await finger(page, { standIn: true });
  const [x, y] = await middle(row(page, "One"));
  await f.hold(x, y);
  await expect(menu(page)).toBeVisible();
  await f.creep(x, y + 90);
  await f.up();
  await page.waitForTimeout(300);
  await expect(menu(page)).toBeVisible();
  expect(await sections(page)).toEqual(before);
});

test("the menu Android and Windows ask for themselves takes no second menu", async ({ page }) => {
  await withSections(page, ["One", "Two"]);
  await countMenus(page);
  const f = await finger(page);
  const [x, y] = await middle(row(page, "One"));
  const theirs = () => page.evaluate(({ x, y }) => {
    document.elementFromPoint(x, y)!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y }));
  }, { x, y });
  // Before ours, which it brings forward.
  await f.down(x, y);
  await page.waitForTimeout(250);
  await theirs();
  await expect(item(page, "Rename")).toBeVisible();
  await page.waitForTimeout(500);
  await f.up();
  expect(await counted(page)).toEqual({ asks: 1, menus: 1 });
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  // After ours, as Windows does when the finger lifts.
  await f.hold(x, y);
  await f.up();
  await theirs();
  await page.waitForTimeout(300);
  expect(await counted(page)).toEqual({ asks: 2, menus: 2 });
  await expect(menu(page)).toHaveCount(1);
});

test("after a finger's hold the keys for a menu are a keyboard's again", async ({ page }) => {
  await threeProjects(page);
  const f = await finger(page);
  const project = page.locator(".project-row").first();
  await f.hold(...await middle(project, -200));
  await f.up();
  await expect(item(page, "Select")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await project.locator(".outline-open").focus();
  await page.keyboard.press("Shift+F10");
  await expect(item(page, "Duplicate")).toBeVisible();
  await expect(item(page, "Select")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);

  // The key's own `contextmenu`, which a browser sends to what has the keyboard.
  await f.hold(...await middle(project, -200));
  await f.up();
  await page.keyboard.press("Escape");
  await countMenus(page);
  await page.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  });
  expect((await counted(page)).asks).toBe(1);
});

test("the Saved mark's window and a list in Settings close by a tap outside", async ({ page }) => {
  await create(page, "Tides");
  const f = await finger(page);
  const health = page.locator(".health-popover:not([data-state=closing])");
  await f.tap(...await middle(page.locator(".save-status")));
  await expect(health).toBeVisible();
  await f.tap(700, 700);
  await expect(health).toHaveCount(0);

  const settings = await openSettings(page, "Writing");
  await openList(page, "toolbar.order");
  const group = page.locator("[data-toolbar-setting-group]");
  await expect(group.first()).toBeVisible();
  // The tap lands on a tab, which it must not press.
  const tab = settings.getByRole("tab", { name: "General", exact: true });
  await f.tap(...await middle(tab));
  await expect(group).toHaveCount(0);
  await page.waitForTimeout(300);
  await expect(tab).toHaveAttribute("aria-selected", "false");
  await f.tap(...await middle(tab));
  await expect(tab).toHaveAttribute("aria-selected", "true");
});

test.describe("upright", () => {
  test.use({ viewport: UPRIGHT, screen: UPRIGHT });
  test("hold and drag in the sidebar and on the Projects page, with a second finger beside it", async ({ page }) => {
    await withSections(page, ["One", "Two", "Three"]);
    const before = await sections(page);
    const f = await finger(page);
    await f.hold(...await middle(row(page, "One")));
    await expect(menu(page)).toBeVisible();
    const [x, y] = await middle(row(page, "Three"));
    await f.slide(x, y + 6);
    await f.second.tap(...await middle(row(page, "Opening")));
    await expect(lifted(page)).toHaveCount(1);
    await f.up();
    await expect.poll(() => sections(page)).toEqual([before[0], "Two", "Three", "One"]);
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await createHere(page, "Beta");
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await expect(page.locator(".project-row")).toHaveCount(2);
    const names = await projects(page);
    const rows = page.locator(".project-row");
    await f.hold(...await middle(rows.nth(0), -100));
    await expect(menu(page)).toBeVisible();
    const [px, py] = await middle(rows.nth(1), -100);
    await f.slide(px, py + 8);
    await f.up();
    await expect.poll(() => projects(page)).toEqual([names[1], names[0]]);
  });
});

test.describe("at a computer", () => {
  test.use({ hasTouch: false });
  test("the pen of a drawing tablet drags at once, like the mouse it is", async ({ page }) => {
    await withSections(page, ["One", "Two"]);
    const before = await sections(page);
    const pen = await finger(page, { pen: true });
    const [x, y] = await middle(row(page, "One"));
    await pen.down(x, y);
    await pen.slide(x, (await middle(row(page, "Two")))[1] + 6);
    await expect(lifted(page)).toHaveCount(1);
    await expect(menu(page)).toHaveCount(0);
    await pen.up();
    await expect.poll(() => sections(page)).toEqual([before[0], "Two", "One"]);
  });
});
