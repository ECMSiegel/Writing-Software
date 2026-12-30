import { expect, test, type Locator, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { tabKey } from "./helpers/tab";
import { storedProject } from "./helpers/pdf";
import { ink } from "./layout-helpers";
import { colourOf, create, para, seedBlocks } from "./pages-helpers";
import { snapshot as makeSnapshot } from "./helpers/snapshot";
import { insertFootnote } from "./helpers/research";

const saved = (page: Page) => expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });

test("a version opens as pages in the main area, changes nothing, and restores with a safety snapshot", async ({ page }) => {
  await create(page, "Version pages");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First wording");
  await saved(page);
  await makeSnapshot(page, "Keep first");
  await editor.fill("Second wording");
  await saved(page);
  await makeSnapshot(page, "Keep second");
  await editor.fill("Third wording");
  await saved(page);

  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  // The sidebar lists no versions; the History panel does.
  await expect(page.locator(".sidebar").getByRole("button", { name: /Keep first/ })).toHaveCount(0);
  const before = (await storedProject(page)).revision;
  await page.locator(".versions").getByRole("button", { name: /Keep first/ }).click();

  const pages = page.locator(".version-pages");
  await expect(pages).toBeVisible();
  await expect(page.locator(".preview-dialog")).toHaveCount(0);
  await expect(pages).toContainText("Keep first");
  await expect(pages.locator(".read-prose")).toContainText("First wording");
  await expect(pages.locator(".read-prose")).not.toContainText("Third wording");
  expect((await storedProject(page)).revision).toBe(before);

  await pages.getByRole("button", { name: "Back to the manuscript" }).click();
  await expect(pages).toHaveCount(0);
  await expect(editor).toContainText("Third wording");
  expect((await storedProject(page)).revision).toBe(before);

  await page.locator(".versions").getByRole("button", { name: /Keep first/ }).click();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(editor).toContainText("First wording");
  await expect(pages).toHaveCount(0);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions").getByRole("button", { name: /Before restoring/ }).first()).toBeVisible();
});

test("a version with a footnote shows its number and note", async ({ page }) => {
  await create(page, "Version footnote");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Claim text");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await insertFootnote(page);
  await saved(page);
  await makeSnapshot(page, "With note");
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /With note/ }).click();
  const pages = page.locator(".version-pages");
  const number = pages.locator(".read-prose sup").first();
  await expect(number).toHaveText("1");
  await expect(pages.getByRole("heading", { name: "Notes" })).toBeVisible();
  // RD-9: the number is a Tab stop and takes the app's own ring (2 px, square, accent), not the web view's.
  // Wide enough for the sheet at its full size: a scaled sheet scales the ring too.
  await page.setViewportSize({ width: 2560, height: 1415 });
  await pages.getByRole("button", { name: "Restore this version" }).focus();
  const reached = () => number.evaluate((el) => el === document.activeElement);
  for (let i = 0; i < 12 && !(await reached()); i++) await page.keyboard.press(tabKey(page));
  await expect(number).toBeFocused();
  const accent = await colourOf(number.locator(".."), "--accent");
  await expect(number).toHaveCSS("outline-style", "solid");
  await expect(number).toHaveCSS("outline-width", "2px");
  await expect(number).toHaveCSS("outline-color", accent);
});

/** Two snapshots with different text, History open, the first one shown as pages. */
async function versionOpen(page: Page, title: string) {
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First wording");
  await saved(page);
  await makeSnapshot(page, "Keep first");
  await editor.fill("Third wording");
  await saved(page);
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /Keep first/ }).click();
  await expect(page.locator(".version-pages")).toBeVisible();
  return editor;
}

/** True when a mouse at the button's centre would land on the button. */
const onTop = (page: Page, name: string) =>
  page.locator(".version-pages").getByRole("button", { name }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit);
  });

for (const width of [900, 1280]) {
  test(`at ${width} px Back and Restore can be clicked with the mouse`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const editor = await versionOpen(page, `Reach ${width}`);
    const pages = page.locator(".version-pages");
    // Where the History panel lies over the main area, closing it keeps the version on screen.
    if (!(await onTop(page, "Restore this version"))) {
      await page.getByRole("button", { name: "Close snapshots & history" }).click();
      await expect(page.locator(".versions")).toHaveCount(0);
      await expect(pages).toBeVisible();
    }
    expect(await onTop(page, "Back to the manuscript"), "Back is on top").toBe(true);
    expect(await onTop(page, "Restore this version"), "Restore is on top").toBe(true);
    await pages.getByRole("button", { name: "Restore this version" }).click();
    await expect(editor).toContainText("First wording");
    await expect(pages).toHaveCount(0);
    await showTuckedSidebar(page); // T1079: at 900 the sidebar goes when the pointer leaves it
    await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
    await expect(page.locator(".versions").getByRole("button", { name: /Before restoring Keep first/ })).toBeVisible();
  });
}

test("two versions with the same name each show their own date", async ({ page }) => {
  await create(page, "Same names");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Older wording");
  await saved(page);
  await makeSnapshot(page, "Same name");
  await page.clock.setFixedTime(new Date(Date.now() + 2 * 60 * 60 * 1000)); // dates show minutes: keep the two apart
  await editor.fill("Newer wording");
  await saved(page);
  await makeSnapshot(page, "Same name");
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  const rows = page.locator(".versions .version-item").filter({ hasText: "Same name" });
  await expect(rows).toHaveCount(2);
  const dates = await rows.locator("small").allTextContents();
  expect(dates[0]).not.toBe(dates[1]);
  for (const i of [0, 1]) {
    await rows.nth(i).click();
    await expect(page.locator(".version-pages-bar small")).toHaveText(dates[i]);
  }
});

test("any sidebar navigation leaves the version page", async ({ page }) => {
  const editor = await versionOpen(page, "Leave by sidebar");
  const pages = page.locator(".version-pages");
  // At 1280 px the sidebar steps out of History's way.
  const reopen = async () => {
    await showTuckedSidebar(page);
    await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
    await page.locator(".versions").getByRole("button", { name: /Keep first/ }).click();
    await expect(pages).toBeVisible();
  };
  // The section already open: nothing about the selection changes, yet the version goes.
  await showTuckedSidebar(page);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Opening/ }).click();
  await expect(pages).toHaveCount(0);
  await expect(editor).toContainText("Third wording");

  await reopen();
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Comments", exact: true }).click();
  await expect(pages).toHaveCount(0);
});

// HS-4: the bar (name and date at the start, Back and Restore at the end) stays at the top of the scrolling page; one help line.
const SIXTY = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} of the saved wording, long enough to fill a line or two on the page.`).join("\n");

/** A version of 60 paragraphs open from the snapshot list, History closed so nothing lies over the bar. */
async function longVersionOpen(page: Page, title: string) {
  // The sidebar tucks away at narrow sizes (WS-1) and the History button lives in it: open at 1440 x 900, resize afterwards.
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(SIXTY);
  await saved(page);
  await makeSnapshot(page, "Sixty paragraphs");
  await editor.fill("Third wording");
  await saved(page);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  const row = page.locator(".versions .version-item").filter({ hasText: "Sixty paragraphs" });
  const date = (await row.locator("small").first().textContent())!.trim();
  await row.click();
  await expect(page.locator(".version-pages")).toBeVisible();
  const close = page.getByRole("button", { name: "Close snapshots & history" });
  if (await close.count()) await close.click();
  await expect(page.locator(".version-pages")).toBeVisible();
  return date;
}

test("the bar groups name with date and Back with Restore, with one border and one help line", async ({ page }) => {
  await longVersionOpen(page, "Bar blocks");
  await page.setViewportSize({ width: 1280, height: 900 });
  const pages = page.locator(".version-pages");
  const bar = pages.locator(".version-pages-bar");
  const box = async (loc: ReturnType<Page["locator"]>) => (await loc.boundingBox())!;
  // Name and date share one block at the bar's start.
  const label = bar.locator(".row-label");
  await expect(label.locator("h2")).toHaveText("Sixty paragraphs");
  await expect(label.locator("small")).toHaveCount(1);
  const barBox = await box(bar);
  expect(Math.abs((await box(label)).x - barBox.x), "name block starts at the bar's start").toBeLessThanOrEqual(1);
  // Back and Restore share one block at the bar's end; its right edge is the page text's right edge.
  const trail = bar.locator(".row-trail");
  await expect(trail.getByRole("button", { name: "Back to the manuscript" })).toBeVisible();
  await expect(trail.getByRole("button", { name: "Restore this version" })).toBeVisible();
  const help = await box(pages.locator(".panel-help").first());
  const restore = await box(trail.getByRole("button", { name: "Restore this version" }));
  expect(Math.abs(restore.x + restore.width - (help.x + help.width)), "Restore's right edge against the text's right edge").toBeLessThanOrEqual(1);
  expect(await bar.evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe("1px");
  // One quiet line of help.
  await expect(pages.locator(".panel-help")).toHaveCount(1);
});

for (const size of [{ width: 1440, height: 900 }, { width: 850, height: 600 }]) {
  test(`at ${size.width} x ${size.height} the bar stays at the top of the page scrolled to its end`, async ({ page }) => {
    const date = await longVersionOpen(page, `Sticky ${size.width}`);
    await page.setViewportSize(size);
    const pages = page.locator(".version-pages");
    const bar = pages.locator(".version-pages-bar");
    const barTop = async () => (await bar.boundingBox())!.y - (await pages.boundingBox())!.y;
    const startTop = await barTop();
    const text = await pages.locator(".read-prose").innerText();
    await pages.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => pages.evaluate((el) => el.scrollTop)).toBeGreaterThan(300);
    expect(await barTop(), "bar's top against the scroller's top").toBeLessThanOrEqual(1);
    await expect(bar.locator("h2")).toHaveText("Sixty paragraphs");
    await expect(bar.locator("small")).toHaveText(date);
    expect(await onTop(page, "Restore this version"), "Restore can be clicked, not covered by a page").toBe(true);
    await pages.evaluate((el) => { el.scrollTop = 0; });
    await expect.poll(barTop).toBeCloseTo(startTop, 0);
    expect(await pages.locator(".read-prose").innerText()).toBe(text);
  });
}

test("a long version keeps its bar", async ({ page }) => {
  await longVersionOpen(page, "Long at rest");
  const pages = page.locator(".version-pages");
  for (const [width, height] of [[2560, 1415], [850, 600]]) {
    await page.setViewportSize({ width, height });
    // The page as it opens, before any scroll: where the bar, the help line and the first page sit.
    await pages.evaluate((el) => { el.scrollTop = 0; });
    await page.waitForTimeout(250);
    const gaps = await pages.evaluate((el) => {
      const top = (sel: string) => el.querySelector(sel)!.getBoundingClientRect();
      const bar = top(".version-pages-bar");
      return {
        scrollerToBar: bar.top - el.getBoundingClientRect().top,
        barToHelp: top(":scope > .panel-help").top - bar.bottom,
        barToFirstPage: top(".page-sheet").top - bar.bottom,
      };
    });
    // As it opens the bar is the first thing in the page (no air above it), with the help line and the first page below it.
    expect(Math.abs(gaps.scrollerToBar), "scroller's top to the bar's top at rest").toBeLessThanOrEqual(1);
    expect(gaps.barToHelp, "the help line starts below the bar").toBeGreaterThanOrEqual(0);
    expect(gaps.barToFirstPage, "the first page starts below the bar").toBeGreaterThan(gaps.barToHelp);
  }
});

// I8: a saved version is drawn in the type and heading look of its own template and settings, as the page is.
const LOOK = [1, 2, 3, 4].map((level) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text: `Head ${level}` }] }));

/** How the first block holding `words` is drawn inside `sheet`: its type, the space around it, and the height of its ink. */
async function drawn(sheet: Locator, words: string) {
  const block = sheet.locator(":is(h1, h2, h3, h4, h5, h6, p)").filter({ hasText: words }).first();
  const { type, space } = await block.evaluate((el) => {
    const s = getComputedStyle(el);
    return { type: [s.fontFamily, s.fontSize, s.fontWeight, s.fontStyle, s.lineHeight], space: [s.marginTop, s.marginBottom] };
  });
  const box = await ink(block);
  return { type, space, ink: box.bottom - box.top };
}

test("a saved version of a Chicago project keeps the page's type and heading look", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: /^Chicago/ }).click();
  await page.getByLabel("Project title").fill("Look kept");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await saved(page);
  const marked = [["Raised "], ["up", "superscript"], [" and "], ["down", "subscript"], [" words."]]
    .map(([text, type]) => ({ type: "text", text, ...(type ? { marks: [{ type }] } : {}) }));
  await seedBlocks(page, [...LOOK, para("Body words."), { type: "paragraph", content: marked }]);
  const words = [...LOOK.map((h) => h.content[0].text), "Body words."];
  const sheet = page.locator(".writing-surface.ProseMirror");
  const onPage = [];
  for (const w of words) onPage.push(await drawn(sheet, w));
  const paperWidth = (await page.locator(".editor-paper").boundingBox())!.width;
  const desk = await page.locator(".writer .is-paged").evaluate((el) => getComputedStyle(el).backgroundColor);

  await makeSnapshot(page, "Look");
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /Look/ }).first().click();
  await page.getByRole("button", { name: "Close snapshots & history" }).click();
  const version = page.locator(".version-pages .writing-surface");
  await expect(version).toContainText("Body words.");
  await expect(version, "two spaces in a row stay two").toHaveCSS("white-space", "pre-wrap");
  await expect(page.locator(".version-pages"), "the desk is the editor's").toHaveCSS("background-color", desk);
  // The History panel has left and the sheet has its full width again.
  await expect.poll(async () => (await page.locator(".version-pages .editor-paper").boundingBox())!.width, { message: "both sheets at one scale" }).toBeCloseTo(paperWidth, 0);

  for (const [i, w] of words.entries()) {
    const inHistory = await drawn(version, w);
    expect.soft(inHistory.type, `${w}: family, size, weight, style, line height`).toEqual(onPage[i].type);
    expect.soft(inHistory.space, `${w}: space above and below`).toEqual(onPage[i].space);
    expect.soft(Math.abs(inHistory.ink - onPage[i].ink), `${w}: ink height`).toBeLessThanOrEqual(1);
  }
  expect((await drawn(version, "Look kept")).type, "the version's title takes the level 1 look").toEqual(onPage[0].type);

  // Raised and lowered words stand off the line, and their line is no taller than a plain one.
  const line = version.locator("p").filter({ hasText: "Raised up" }).first();
  expect(await line.locator("sup.script, sub.script").count(), "raised and lowered words are marked").toBe(2);
  const shift = await line.evaluate((p) => {
    const foot = (el: Element) => el.getBoundingClientRect().bottom;
    const plain = foot(p.querySelector("span")!);
    return { up: plain - foot(p.querySelector("sup")!), down: foot(p.querySelector("sub")!) - plain, height: p.getBoundingClientRect().height };
  });
  expect(shift.up, "the raised word ends above the line's foot").toBeGreaterThan(2);
  expect(shift.down, "the lowered word ends below it").toBeGreaterThan(1);
  const twin = await version.locator("p").filter({ hasText: "Body words." }).first().evaluate((p) => p.getBoundingClientRect().height);
  expect(Math.abs(shift.height - twin), "line pitch").toBeLessThanOrEqual(0.5);
});

test("Go to Bibliography, from the menu bar, leaves a version's pages for the Bibliography", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await create(page, "Version to list", "Chicago");
  await makeSnapshot(page, "Keep first");
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /Keep first/ }).click();
  await expect(page.locator(".version-pages")).toBeVisible();
  await page.evaluate(() => void window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "go:bibliography" })));
  await expect(page.locator(".version-pages")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Include uncited sources" })).toBeVisible();
});
