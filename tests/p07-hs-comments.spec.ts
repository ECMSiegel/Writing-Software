import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";

// HS-7: the Comments page is one centred column (as Read's text column), its title is the row's name "Comments",
// "Add task" is a quiet button with a plus icon at the end of the title row, and the empty page says how to add one.

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

const LONG = Array.from({ length: 8 }, (_, i) => `Sentence ${i + 1} of the long passage keeps going for a while.`).join(" ");

// Selects the whole section text and comments on it (the quotation is the whole paragraph). The comment button is
// reached at 1600 x 900 (at a narrow window it may sit in the toolbar's overflow); the window size is put back after.
async function commentOnAll(page: Page, note: string) {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1600, height: 900 });
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await expect.poll(() => editor.evaluate(() => (window.getSelection()?.toString() ?? "").length)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Note", { exact: true }).fill(note);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize(size);
}

async function openComments(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Comments$/ }).click();
  await expect(page.locator(".feature-panel")).toBeVisible();
  // At a narrow window the revealed sidebar lies over the page's left edge: move away, or Escape, so it tucks again.
  const size = page.viewportSize()!;
  await page.mouse.move(size.width - 10, size.height / 2);
  if ((await page.locator(".sidebar-shell.is-overlay.is-revealed").count()) > 0) await page.keyboard.press("Escape");
  await expect(page.locator(".sidebar-shell.is-overlay.is-revealed")).toHaveCount(0);
}

async function addTask(page: Page, note: string) {
  await page.locator(".feature-panel").getByRole("button", { name: "Add task" }).click();
  await page.getByLabel("Note", { exact: true }).fill(note);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

// The column checks shared by every state: nothing wider than the pane, every item inside the column, quotations
// wrapped inside their item, items centred and at most 720 px wide, Add task ending on the items' right edge.
async function columnChecks(page: Page, label: string) {
  const r = await page.locator(".feature-panel").evaluate((panel) => {
    const p = panel.getBoundingClientRect();
    const right = p.left + panel.clientWidth;
    const header = panel.querySelector("header")!.getBoundingClientRect();
    const add = [...panel.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Add task")!;
    const items = [...panel.querySelectorAll("article.feature-item")].map((el) => {
      const b = el.getBoundingClientRect();
      const q = el.querySelector("blockquote")?.getBoundingClientRect();
      return { left: b.left - p.left, right: right - b.right, width: b.width, itemRight: b.right, quoteRight: q?.right ?? null };
    });
    return {
      scroll: panel.scrollWidth,
      client: panel.clientWidth,
      columnRight: header.right,
      addRight: add.getBoundingClientRect().right,
      addIcon: add.querySelector("svg") !== null,
      items,
    };
  });
  expect(r.scroll, `${label}: the pane does not scroll sideways`).toBeLessThanOrEqual(r.client);
  expect(r.addIcon, `${label}: Add task has an icon`).toBe(true);
  for (const it of r.items) {
    expect(it.width, `${label}: an item is at most 720 px wide`).toBeLessThanOrEqual(720);
    expect(Math.abs(it.left - it.right), `${label}: an item is centred in the pane (left ${it.left}, right ${it.right})`).toBeLessThanOrEqual(2);
    expect(it.itemRight, `${label}: an item ends inside the column`).toBeLessThanOrEqual(r.columnRight + 0.5);
    if (it.quoteRight !== null) expect(it.quoteRight, `${label}: the quotation wraps inside its item`).toBeLessThanOrEqual(it.itemRight + 0.5);
    expect(Math.abs(r.addRight - it.itemRight), `${label}: Add task ends on the items' right edge`).toBeLessThanOrEqual(1);
  }
  return r;
}

test("HS-7: the Comments page is one column named Comments, with a quiet Add task and a hint", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await newProject(page, "Comments column");
  await openComments(page);
  const panel = page.locator(".feature-panel");
  await expect(panel).toContainText("Comment on selection");
  await addTask(page, "Check the dates");
  await expect(panel.getByRole("heading", { name: "Comments", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText("Comments");
  await columnChecks(page, "one task");
  const gap = await panel.evaluate((el) => {
    const label = [...el.querySelectorAll("label")].find((l) => l.textContent?.includes("Show resolved"))!;
    const box = label.querySelector("input")!.getBoundingClientRect();
    const text = [...label.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())!;
    const range = document.createRange();
    range.selectNodeContents(text);
    const rects = [...range.getClientRects()].filter((rc) => rc.width > 0);
    return rects[0].left - box.right;
  });
  expect(gap, "Show resolved: space between the box and its words").toBeGreaterThanOrEqual(6);
});

for (const [width, height] of [[1600, 900], [850, 600]] as const) {
  test(`HS-7 (a) no items, (b) one long quotation, (c) twelve items, at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await newProject(page, `Comments ${width}`);
    await openComments(page);
    await columnChecks(page, "(a) empty");
    await expect(page.locator(".feature-panel")).toContainText("Comment on selection");

    await showTuckedSidebar(page);
    await page.locator(".sidebar").getByText("Opening", { exact: true }).first().click();
    const editor = page.getByRole("textbox", { name: "Writing editor" });
    await editor.fill(LONG);
    expect(LONG.length).toBeGreaterThanOrEqual(400);
    await commentOnAll(page, "A long quotation");
    await openComments(page);
    await expect(page.locator("article.feature-item")).toHaveCount(1);
    await columnChecks(page, "(b) one long quotation");

    await showTuckedSidebar(page);
    await page.locator(".sidebar").getByText("Opening", { exact: true }).first().click();
    for (let i = 2; i <= 6; i++) await commentOnAll(page, `Comment ${i}`);
    await openComments(page);
    for (let i = 1; i <= 6; i++) await addTask(page, `Task ${i}`);
    const resolve = page.locator("article.feature-item").filter({ hasText: /^Task [456]/ }).locator("input[type=checkbox]");
    for (let i = 0; i < 3; i++) {
      await resolve.first().click(); // a resolved item leaves the list while Show resolved is off
      await expect(page.locator("article.feature-item")).toHaveCount(11 - i);
    }
    await page.getByLabel("Show resolved").check();
    await expect(page.locator("article.feature-item")).toHaveCount(12);
    const panel = page.locator(".feature-panel");
    const before = { title: await panel.locator("h1").boundingBox(), add: await panel.getByRole("button", { name: "Add task" }).boundingBox() };
    await columnChecks(page, "(c) twelve items");
    await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const last = await page.locator("article.feature-item").last().boundingBox();
    const box = await panel.evaluate((el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.top + el.clientHeight }; });
    expect(last!.y, "the last item is fully in view after scrolling to the end").toBeGreaterThanOrEqual(box.top - 0.5);
    expect(last!.y + last!.height, "the last item is fully in view after scrolling to the end").toBeLessThanOrEqual(box.bottom + 0.5);
    await panel.evaluate((el) => { el.scrollTop = 0; });
    expect(await panel.locator("h1").boundingBox(), "the heading is back where it began").toEqual(before.title);
    expect(await panel.getByRole("button", { name: "Add task" }).boundingBox(), "Add task is back where it began").toEqual(before.add);
    await panel.getByRole("button", { name: "Add task" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
}

// Pictures. Question: do the title, Add task and the items read as one column, and does a long quotation stay inside its item?
for (const [width, height] of [[2560, 1415], [1240, 840], [850, 600]] as const) {
  test(`HS-7 shots: the Comments page empty, with one long quotation, with twelve items scrolled to the end, ${width} x ${height}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await newProject(page, "Comments shots");
    const shoot = async (name: string) => {
      await page.mouse.move(width - 10, height / 2);
      // No focus ring left on the sidebar strip (Escape returns focus there), and the tucking sidebar has finished sliding out.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.screenshot({ path: testInfo.outputPath(`hs7-${name}-${width}x${height}-${scheme}.png`) });
      }
      await page.emulateMedia({ colorScheme: "light" });
    };
    await openComments(page);
    await shoot("empty");
    await showTuckedSidebar(page);
    await page.locator(".sidebar").getByText("Opening", { exact: true }).first().click();
    await page.getByRole("textbox", { name: "Writing editor" }).fill(LONG);
    await commentOnAll(page, "A long quotation");
    await openComments(page);
    await shoot("one-long-quotation");
    await showTuckedSidebar(page);
    await page.locator(".sidebar").getByText("Opening", { exact: true }).first().click();
    for (let i = 2; i <= 6; i++) await commentOnAll(page, `Comment ${i}`);
    await openComments(page);
    for (let i = 1; i <= 6; i++) await addTask(page, `Task ${i}`);
    const resolve = page.locator("article.feature-item").filter({ hasText: /^Task [456]/ }).locator("input[type=checkbox]");
    for (let i = 0; i < 3; i++) {
      await resolve.first().click(); // a resolved item leaves the list while Show resolved is off
      await expect(page.locator("article.feature-item")).toHaveCount(11 - i);
    }
    await page.getByLabel("Show resolved").check();
    await expect(page.locator("article.feature-item")).toHaveCount(12);
    await shoot("twelve-top");
    await page.locator(".feature-panel").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await shoot("twelve-end");
  });
}
