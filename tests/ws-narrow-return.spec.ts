import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { editorCaughtUp } from "./editor-sync";
import { tabKey } from "./helpers/tab";

// WS-18 (0.7.0): the narrowest single writer. At 850 x 600 (the window's smallest) and 862 x 682 the
// Research panel's "Close research" stays in view and reachable, one press gives the page back, and
// opening Research again the way a person would (the Research heading, the tucked sidebar shown by its
// edge strip) shows the same source at the same place, with the writer's caret and text untouched.
// Nothing about it is saved: a fresh load opens Research as before.

const LETTER = 816;

async function frames(page: Page, n: number) {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let left = count;
        const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
        requestAnimationFrame(step);
      }),
    n,
  );
}

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

/** A new project with one long section (60 paragraphs), opened in Page view. */
async function longProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(editor(page)).toBeVisible();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const lines = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} of the narrow return, written long enough to wrap across the line at least once on a page.`);
    p.entries[0].content = { type: "doc", content: lines.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) };
    p.entries[0].text = lines.join("\n");
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
  });
  await page.reload();
  await expect(editor(page)).toContainText("Paragraph 60 of the narrow return");
  await expect(page.locator(".editor-paper").first()).toBeVisible();
}

/** Research opened by its sidebar heading; a tucked sidebar is shown from its edge strip first. */
async function openResearchByHeading(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
  // The shown sidebar is put away again with Escape (focus is still in it), as a writer would; Research stays.
  if (await page.locator(".sidebar-shell.is-overlay.is-revealed").count()) {
    await page.keyboard.press("Escape");
    await expect(page.locator(".sidebar-shell.is-overlay.is-revealed")).toHaveCount(0);
    await expect(page.locator(".research-aside")).toBeVisible();
  }
  // The panel's entrance motion has finished before anything is measured. MAC-1: by polling for no running motion in
  // it, not by awaiting each motion's end: the research rail's lines (.spy-line) move by CSS transitions, and one that
  // a newer position replaces is cancelled, whose end rejects with AbortError ("The user aborted a request").
  const aside = page.locator(".research-aside");
  await expect.poll(() => aside.evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length)).toBe(0);
}

/** Adds `count` sources the way a user would: through the CSL JSON import (as tests/fp-research-rail.spec.ts). */
async function addSources(page: Page, count: number) {
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    type: "book",
    title: `Source number ${i + 1}`,
    author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press",
    "publisher-place": "Place",
    issued: { "date-parts": [[2000 + (i % 20)]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "many.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(count);
  await page.getByRole("button", { name: "Dismiss notification" }).click(); // "Selected sources added."
}

/** The writer's caret (the editor's own selection), its scroll, its text, the drawn scale and the clipping. */
const writer = (page: Page) =>
  page.evaluate((letter) => {
    const el = document.querySelector<HTMLElement & { editor: any }>('[aria-label="Writing editor"]')!;
    const view = el.editor.view;
    const scroller = document.querySelector<HTMLElement>(".writer-scroll")!;
    const paper = scroller.querySelector<HTMLElement>(".editor-paper")!.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    const $from = view.state.selection.$from;
    return {
      caret: `${view.state.selection.anchor}-${view.state.selection.head}`,
      paragraph: $from.index(0) + 1,
      scrollTop: scroller.scrollTop,
      caretTop: Math.round(view.coordsAtPos(view.state.selection.head).top - box.top),
      text: el.editor.getText() as string,
      paper: Math.round(paper.width * 10) / 10,
      scale: Math.round((paper.width / letter) * 1000) / 1000,
      clipped: paper.right > box.right + 0.5 || paper.left < box.left - 0.5,
    };
  }, LETTER);

/** The Research panel: which source is open, the body's scroll, and where its header and rail sit. */
const panel = (page: Page) =>
  page.evaluate(() => {
    const aside = document.querySelector<HTMLElement>(".research-aside");
    if (!aside) return null;
    const open = aside.querySelector('button.source-toggle[aria-expanded="true"]');
    const body = aside.querySelector<HTMLElement>(".research-body")!;
    const close = aside.querySelector('[aria-label="Close research"]')!.getBoundingClientRect();
    const head = aside.querySelector("header.bar")!.getBoundingClientRect();
    const rail = aside.querySelector(".research-rail")?.getBoundingClientRect();
    return {
      open: open?.getAttribute("aria-controls")?.replace(/-panel$/, "") ?? null,
      scrollTop: body.scrollTop,
      width: aside.getBoundingClientRect().width,
      headTop: head.top,
      railTop: rail ? rail.top : null,
      closeInside:
        close.left >= 0 && close.right <= innerWidth && close.top >= 0 && close.bottom <= innerHeight &&
        close.left >= head.left - 0.5 && close.right <= head.right + 0.5 && close.top >= head.top - 0.5 && close.bottom <= head.bottom + 0.5,
    };
  });

/** Every localStorage key and value, once the save queue has had time to settle. */
async function storage(page: Page) {
  await frames(page, 2);
  await page.waitForTimeout(600); // the preview's save queue writes on a short timer; let it finish
  return page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
}

const changedKeys = (a: Record<string, string | null>, b: Record<string, string | null>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();

/** Keys the app already writes when the panel is opened or closed: none, measured on the tree before WS-18
 *  (the fail-first run logged "keys changed by Close: []" and "keys changed by the round trip: []" at every size). */
const ALLOWED: string[] = [];

/** "Close research" can be reached by Tab from the control before it (the panel's resize separator). */
async function closeReachableByTab(page: Page) {
  await page.getByRole("separator", { name: "Resize side panel" }).focus();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press(tabKey(page));
    if (await page.getByRole("button", { name: "Close research" }).evaluate((el) => el === document.activeElement)) return true;
  }
  return false;
}

const sizes = [
  { width: 850, height: 600, scheme: "light" },
  { width: 850, height: 600, scheme: "dark" },
  { width: 862, height: 682, scheme: "light" },
] as const;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("850 x 600: a source chosen in the sidebar is not overridden by the remembered one", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await longProject(page, "Narrow explicit");
  await openResearchByHeading(page);
  await addSources(page, 30);
  const twentieth = page.locator("[data-research-row]").nth(19);
  await twentieth.locator("button.source-toggle").click();
  await page.locator(".research-body").evaluate((el) => { el.scrollTop = 400; });
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
  // The fifth source's row in the sidebar's Research list names its own target.
  await showTuckedSidebar(page);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Author5 -- Source number 5/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
  const fifthId = await page.locator("[data-research-row]").nth(4).getAttribute("data-research-row");
  await expect(page.locator('button.source-toggle[aria-expanded="true"]')).toHaveAttribute("aria-controls", `${fifthId}-panel`);
  await expect(page.locator('button.source-toggle[aria-expanded="true"]')).toHaveCount(1);
});

for (const { width, height, scheme } of sizes) {
  test(`${width} x ${height} (${scheme}): Close research gives the page back and Research reopens on the same source at the same place`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height });
    await longProject(page, `Narrow ${width} ${scheme}`);
    await openResearchByHeading(page);
    await addSources(page, 30);

    // The 20th source opened, the body scrolled to 400, the caret in the section's third paragraph.
    const twentieth = page.locator("[data-research-row]").nth(19);
    const sourceId = await twentieth.getAttribute("data-research-row");
    await twentieth.locator("button.source-toggle").click();
    await expect(twentieth.locator("button.source-toggle")).toHaveAttribute("aria-expanded", "true");
    await page.locator(".research-body").evaluate((el) => { el.scrollTop = 400; });
    await editor(page).getByText("Paragraph 3 of the narrow return").click();
    await editorCaughtUp(editor(page));
    // The writer scrolled a little, so its scrollTop is a real place (the caret's line stays in view).
    await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = 60; });
    await frames(page, 2);
    const before = await writer(page);
    const beforePanel = (await panel(page))!;
    const storeBefore = await storage(page);
    console.log(`${width}x${height} open: ${JSON.stringify({ ...before, text: before.text.length, panel: beforePanel, sourceId })}`);
    expect(before.paragraph).toBe(3);
    expect(beforePanel.open).toBe(sourceId);
    expect(Math.abs(beforePanel.scrollTop - 400)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: testInfo.outputPath(`${width}x${height}-open-${scheme}.png`) });

    // (a) The sidebar is tucked, the panel is 260 px, and Close research is inside the window and the
    // panel's header and reachable by Tab, also with the body scrolled to its end.
    await expect.soft(page.locator(".sidebar-shell"), "(a) the sidebar is tucked").toHaveClass(/is-overlay/);
    expect.soft(beforePanel.width, "(a) the panel is 260 px wide").toBe(260);
    expect.soft(beforePanel.closeInside, "(a) Close research is inside the window and the header").toBe(true);
    expect.soft(await closeReachableByTab(page), "(a) Close research is reachable by Tab").toBe(true);
    await page.locator(".research-body").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await frames(page, 2);
    expect.soft((await panel(page))!.closeInside, "(a) Close research is inside with the body at its end").toBe(true);
    expect.soft(await closeReachableByTab(page), "(a) Close research is reachable by Tab with the body at its end").toBe(true);
    await page.locator(".research-body").evaluate((el) => { el.scrollTop = 400; });
    await frames(page, 2);
    const atClose = (await panel(page))!;
    expect(Math.abs(atClose.scrollTop - 400)).toBeLessThanOrEqual(2);

    // (b) One press of Close research (keyboard: it has focus from the Tab walk) gives the page back.
    expect(await closeReachableByTab(page)).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page.locator(".research-aside")).toHaveCount(0);
    await frames(page, 3);
    const middle = await writer(page);
    const storeMiddle = await storage(page);
    console.log(`${width}x${height} closed: ${JSON.stringify({ ...middle, text: middle.text.length })}`);
    console.log(`${width}x${height} keys changed by Close: ${JSON.stringify(changedKeys(storeBefore, storeMiddle))}`);
    expect.soft(middle.paper, "(b) the page is at least 814 px wide").toBeGreaterThanOrEqual(814);
    expect.soft(middle.clipped, "(b) the page is not clipped").toBe(false);
    expect.soft(middle.caret, "(b) the caret is unchanged").toBe(before.caret);
    expect.soft(Math.abs(middle.caretTop - before.caretTop), "(b) the caret's line is where it was (within a line)").toBeLessThanOrEqual(24);
    expect.soft(middle.text, "(b) the text is unchanged").toBe(before.text);
    await page.screenshot({ path: testInfo.outputPath(`${width}x${height}-closed-${scheme}.png`) });

    // (c) Research opened again by its heading shows the same source at the same place.
    await openResearchByHeading(page);
    await expect(page.locator(".research-body")).toBeVisible();
    await frames(page, 4);
    const again = (await panel(page))!;
    const end = await writer(page);
    console.log(`${width}x${height} reopened: ${JSON.stringify({ ...end, text: end.text.length, panel: again })}`);
    expect.soft(again.open, "(c) the same source is open").toBe(sourceId);
    expect.soft(Math.abs(again.scrollTop - 400), "(c) the body is at 400 (within 2 px)").toBeLessThanOrEqual(2);
    expect.soft(again.headTop, "(c) the header has not moved").toBe(atClose.headTop);
    expect.soft(again.railTop, "(c) the rail has not moved").toBe(atClose.railTop);
    expect.soft(end.caret, "(c) the caret is unchanged").toBe(before.caret);
    expect.soft(end.text, "(c) the text is unchanged").toBe(before.text);
    await page.screenshot({ path: testInfo.outputPath(`${width}x${height}-reopened-${scheme}.png`) });
    // So the picture can say which source is open: its row brought into view (after the checks above).
    await twentieth.locator("button.source-toggle").scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`${width}x${height}-reopened-source-${scheme}.png`) });

    // (d) Nothing is saved by the round trip beyond what opening and closing the panel wrote before.
    const storeEnd = await storage(page);
    const middleKeys = changedKeys(storeBefore, storeMiddle).filter((k) => !ALLOWED.includes(k));
    const endKeys = changedKeys(storeBefore, storeEnd).filter((k) => !ALLOWED.includes(k));
    console.log(`${width}x${height} keys changed by the round trip: ${JSON.stringify(changedKeys(storeBefore, storeEnd))}`);
    expect.soft(middleKeys, "(d) localStorage in the middle").toEqual([]);
    expect.soft(endKeys, "(d) localStorage at the end").toEqual([]);

    // (e) A fresh load opens Research as today: no source open, the body at its top.
    await page.reload();
    await expect(editor(page)).toBeVisible();
    await openResearchByHeading(page);
    await expect(page.locator("[data-research-row]")).toHaveCount(30);
    await frames(page, 4);
    const fresh = (await panel(page))!;
    console.log(`${width}x${height} after reload: ${JSON.stringify(fresh)}`);
    expect.soft(fresh.open, "(e) no source is open after a fresh load").toBeNull();
    expect.soft(fresh.scrollTop, "(e) the body is at its top after a fresh load").toBe(0);
  });
}
