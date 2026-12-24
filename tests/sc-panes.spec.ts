import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { seedSections, watchWrites, writeMark, writesSince } from "./helpers/sectionScroll";
import { goToComments } from "./helpers/goToComments";

// SC-15: "Scroll through sections" with a PDF beside, paused by a second writing pane,
// reopening within a session, and side panels vs full-pane modes.

const slot = (page: Page, id: string) => page.locator(`.section-slot[data-entry="${id}"]`);
const editorOf = (page: Page, n: number) =>
  page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^${title}$`) });

async function scrollToSlotTop(page: Page, id: string) {
  await page.evaluate((targetId) => {
    const sc = document.querySelector(".writer-scroll")!;
    const el = document.querySelector(`.section-slot[data-entry="${targetId}"]`)!;
    sc.scrollTop = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
  }, id);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function slotTopDelta(page: Page, id: string): Promise<number> {
  return page.evaluate((targetId) => {
    const sc = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    const el = document.querySelector(`.section-slot[data-entry="${targetId}"]`)!.getBoundingClientRect();
    return Math.abs(el.top - sc.top);
  }, id);
}

/** A slot's top against the view's top (negative: the view is that far into the section). */
const slotTop = (page: Page, id: string) => page.evaluate((targetId) => {
  const sc = document.querySelector(".writer-scroll")!.getBoundingClientRect();
  return document.querySelector(`.section-slot[data-entry="${targetId}"]`)!.getBoundingClientRect().top - sc.top;
}, id);

async function expectSlotAtTop(page: Page, id: string) {
  await expect.poll(() => slotTopDelta(page, id), { timeout: 10_000 }).toBeLessThan(8);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
});

test("(a) beside a PDF: scroll stays, PDF keeps its page as caret moves, split saves caret section only", async ({ page }) => {
  await watchWrites(page);
  const ids = await seedSections(page, { count: 6, scroll: true });
  const pdfBytes = Buffer.from(await textPdf([["PDF page one"], ["PDF page two"]]));

  // Add a source with a 2-page PDF and open it beside.
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Ref PDF");
  await page.locator(".source-item").filter({ hasText: "Ref PDF" }).locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "ref.pdf",
    mimeType: "application/pdf",
    buffer: pdfBytes,
  });
  const source = page.locator(".source-item").filter({ hasText: "Ref PDF" });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("ref.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();

  // Scroll stays on in the left pane; PDF is in the right pane.
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  const viewer = page.locator('[role="region"][aria-label="PDF: ref.pdf"]');
  await expect(viewer.locator(".pdf-page")).toHaveCount(2);

  // Scroll the PDF to page 2 and mark the DOM element to prove the PDF pane never remounts.
  await viewer.evaluate((el) => {
    const p2 = el.querySelectorAll(".pdf-page")[1];
    el.scrollTop = p2.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    (window as unknown as { __pdfEl?: Element }).__pdfEl = el;
  });
  const pdfScrollBefore = await viewer.evaluate((el) => el.scrollTop);
  expect(pdfScrollBefore).toBeGreaterThan(50);

  // Move caret to Section 2 -> split key updates to Section 2; PDF keeps its DOM node and scroll.
  await editorOf(page, 2).click();
  const splitKey = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith("personal-word.split."))!);
  await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).panes[0].id, splitKey)).toBe(ids[1]);
  expect(await viewer.evaluate((el) => (window as unknown as { __pdfEl?: Element }).__pdfEl === el)).toBe(true);
  expect(await viewer.evaluate((el) => el.scrollTop)).toBe(pdfScrollBefore);

  // Scroll to Section 5 with the caret still in Section 2: no write to personal-word.split.<id>.
  const mark = await writeMark(page);
  await scrollToSlotTop(page, ids[4]);
  await page.waitForTimeout(300);
  const writes = await writesSince(page, mark);
  expect(writes.filter((w) => w.key === splitKey)).toHaveLength(0);
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).panes[0].id, splitKey)).toBe(ids[1]);
});

test("(b) & (c) second writing pane pauses the mode without changing the setting; closing it returns to where the view was", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 }); // the owner's window: the word count may not move there
  await watchWrites(page);
  const ids = await seedSections(page, { count: 6, scroll: true });
  await editorOf(page, 2).click();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const before = await slotTop(page, ids[1]);

  // Open Section 4 beside -> paused: two ordinary single-section panes, setting still true, and the left footer says so.
  await row(page, "Section 4").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await expect(page.locator(".split-pane-title")).toHaveText(["Section 2", "Section 4"]);
  const storedScroll = await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(k)!).settings?.["writing.scrollThroughSections"];
  });
  expect(storedScroll).toBe(true);
  await expect(page.getByText("Scrolling through sections is paused while two panes are open")).toHaveCount(1);
  await expect(page.locator('.split-pane[data-side="left"] .pane-footer').getByText(/paused/i)).toHaveCount(1);

  // The line stands before the word count: the count is where it is in the same split with the mode off.
  const countX = async () => (await page.locator('.split-pane[data-side="left"] .pane-footer-words').boundingBox())!.x;
  const toggleScroll = async () => {
    await page.keyboard.press("Meta+Shift+p");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Scroll through");
    await expect(page.locator(".command-palette-option")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("combobox", { name: "Search commands" })).toHaveCount(0);
  };
  await toggleScroll();
  await expect(page.getByText(/paused/i)).toHaveCount(0);
  const plainX = await countX();
  await toggleScroll();
  await expect(page.getByText(/paused/i)).toHaveCount(1);
  expect(await countX()).toBeCloseTo(plainX, 0);

  // Close the right pane (Section 4) -> scroll returns to where the view was (A5).
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(1);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await expect(page.getByText(/paused/i)).toHaveCount(0);
  await expect.poll(() => slotTop(page, ids[1]), { timeout: 10_000 }).toBeCloseTo(before, -1);
  await expect(editorOf(page, 2)).toBeFocused();
});

test("(d) & (e) reopening from Projects, Bibliography and back, Comments and back: the view and the caret where they were, nothing mounted away from Manuscript", async ({ page }) => {
  await watchWrites(page);
  const ids = await seedSections(page, { count: 6, scroll: true });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = {
      sources: [{ id: "src-1", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], year: "2019" }],
      notes: [],
      footnotes: [],
    };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
  });
  await page.reload();
  await expect(page.locator(".section-scroll")).toHaveCount(1);

  // Caret in Section 2, scroll Section 5 into view.
  await editorOf(page, 2).click();
  await scrollToSlotTop(page, ids[4]);

  // (d) Leave for Projects page and reopen in the same session -> Section 5 still at the top, the caret in Section 2 (A5).
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.locator(".project-row").filter({ hasText: "Scroll trial" }).locator("button").first().click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await expectSlotAtTop(page, ids[4]);
  await expect(editorOf(page, 2)).toBeFocused();

  // (e) Bibliography and back: nothing mounted on Bibliography, returns to Section 5 at the top.
  await scrollToSlotTop(page, ids[4]);
  await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Bibliography", exact: true }).click();
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await expect(page.locator(".section-slot")).toHaveCount(0);
  await page.locator(".sidebar .group-title").filter({ hasText: /^Manuscript$/ }).click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await expectSlotAtTop(page, ids[4]);
  await expect(editorOf(page, 2)).toBeFocused();

  // Comments and back: nothing mounted in Comments, returns to Section 5 at the top.
  await scrollToSlotTop(page, ids[4]);
  await goToComments(page);
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await page.locator(".sidebar .group-title").filter({ hasText: /^Manuscript$/ }).click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await expectSlotAtTop(page, ids[4]);
  await expect(editorOf(page, 2)).toBeFocused();
});

test("(f) & (g) Research and Fragments panels keep mode on and scroll offset; opening a fragment in sole writer is inactive", async ({ page }) => {
  await watchWrites(page);
  const ids = await seedSections(page, { count: 6, scroll: true });

  // Create a fragment from Section 1 so the Fragments panel has one to open.
  await editorOf(page, 1).click();
  await editorOf(page, 1).press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Fragment alpha words.");
  await editorOf(page, 1).locator("p", { hasText: "Fragment alpha words." }).click({ clickCount: 3 });
  await page.getByRole("button", { name: "Move to Fragments" }).click();

  await editorOf(page, 3).click();
  await scrollToSlotTop(page, ids[2]);
  const offsetBefore = await page.locator(".writer-scroll").evaluate((el) => el.scrollTop);
  await page.evaluate((id) => {
    (window as unknown as { __keptBody?: Element }).__keptBody = document.querySelector(`.section-slot[data-entry="${id}"] .ProseMirror`)!;
  }, ids[2]);

  // Open Research panel: mode stays on, same scroll offset and live body.
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  expect(await page.locator(".writer-scroll").evaluate((el) => el.scrollTop)).toBe(offsetBefore);
  expect(await slot(page, ids[2]).locator(".ProseMirror").evaluate((el) => el === (window as unknown as { __keptBody?: Element }).__keptBody)).toBe(true);
  await page.getByRole("button", { name: "Close research" }).click();
  expect(await page.locator(".writer-scroll").evaluate((el) => el.scrollTop)).toBe(offsetBefore);

  // Open Fragments panel: mode stays on, same scroll offset and live body.
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await expect(page.locator(".fragment-library")).toBeVisible();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  expect(await page.locator(".writer-scroll").evaluate((el) => el.scrollTop)).toBe(offsetBefore);
  expect(await slot(page, ids[2]).locator(".ProseMirror").evaluate((el) => el === (window as unknown as { __keptBody?: Element }).__keptBody)).toBe(true);

  // (g) Open fragment in sole writer -> ordinary path ("inactive"); opening a section brings scroll back.
  await page.locator(".fragment-library .fragment-item .fragment-title").first().click();
  await page.getByRole("button", { name: "Open in editor" }).click();
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText("Fragment alpha words.");

  await row(page, "Section 3").click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await expectSlotAtTop(page, ids[2]);
});

test("(h) History panel keeps mode on; showing a version is inactive; closing returns to Section 3", async ({ page }) => {
  await watchWrites(page);
  const ids = await seedSections(page, { count: 6, scroll: true });

  await editorOf(page, 3).click();
  await editorOf(page, 3).press("End");
  await page.keyboard.type(" Added words.");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  const caretOffset = await editorOf(page, 3).evaluate((el) => {
    const ed = (el as unknown as { editor: { state: { selection: { head: number } } } }).editor;
    return ed.state.selection.head;
  });

  await scrollToSlotTop(page, ids[2]);
  // T1067 ruling 5: the view 400 px into Section 3, so a return to its top is told apart from a return to the same place.
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop += 400; });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await slotTop(page, ids[2])).toBeCloseTo(-400, 0);
  const scrollBefore = await page.locator(".writer-scroll").evaluate((el) => el.scrollTop);
  await page.evaluate((id) => {
    (window as unknown as { __histBody?: Element }).__histBody = document.querySelector(`.section-slot[data-entry="${id}"] .ProseMirror`)!;
  }, ids[2]);

  // Open History panel: scroll and live body stay.
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions")).toBeVisible();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  expect(await page.locator(".writer-scroll").evaluate((el) => el.scrollTop)).toBe(scrollBefore);
  expect(await slot(page, ids[2]).locator(".ProseMirror").evaluate((el) => el === (window as unknown as { __histBody?: Element }).__histBody)).toBe(true);

  // Take a snapshot and show it: ordinary path ("inactive").
  await page.locator(".versions").getByRole("button", { name: "Take snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Snap one");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /Snap one/ }).click();
  await expect(page.locator(".version-pages")).toBeVisible();
  await expect(page.locator(".section-scroll")).toHaveCount(0);

  // Close version and History panel: back to Section 3 at the same place in it (400 px in) and the same caret offset.
  await page.locator(".version-pages").getByRole("button", { name: "Back to the manuscript" }).click();
  await page.getByRole("button", { name: "Close snapshots & history" }).click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await expect.poll(() => slotTop(page, ids[2]), { timeout: 10_000 }).toBeCloseTo(-400, -1);
  await page.waitForTimeout(500);
  expect(await slotTop(page, ids[2]), "the place holds once the sections around it have drawn").toBeCloseTo(-400, -1);
  const caretAfter = await editorOf(page, 3).evaluate((el) => {
    const ed = (el as unknown as { editor: { state: { selection: { head: number } } } }).editor;
    return ed.state.selection.head;
  });
  expect(caretAfter).toBe(caretOffset);
});

// T1067 ruling 6: in the scrolling view, deleting the caret's section beside a PDF keeps the PDF (the same node) and moves
// the split's writing pane to the section the caret lands in (today the first section; SC-13 may change where).
test("(i) beside a PDF, deleting the caret's section keeps the PDF open and the pane on the caret's new section", async ({ page }) => {
  const ids = await seedSections(page, { count: 6, scroll: true });
  const pdfBytes = Buffer.from(await textPdf([["PDF page one"], ["PDF page two"]]));
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Ref PDF");
  await page.locator(".source-item").filter({ hasText: "Ref PDF" }).locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "ref.pdf", mimeType: "application/pdf", buffer: pdfBytes,
  });
  const source = page.locator(".source-item").filter({ hasText: "Ref PDF" });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("ref.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  const viewer = page.locator('[role="region"][aria-label="PDF: ref.pdf"]');
  await expect(viewer.locator(".pdf-page")).toHaveCount(2);
  await viewer.evaluate((el) => { (window as unknown as { __pdfEl?: Element }).__pdfEl = el; });

  await editorOf(page, 3).click();
  const splitKey = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith("personal-word.split."))!);
  const pane = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null")?.panes?.find((p: { kind: string }) => p.kind === "entry")?.id ?? null, splitKey);
  await expect.poll(pane).toBe(ids[2]);

  await row(page, "Section 3").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await expect(row(page, "Section 3")).toHaveCount(0);
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  expect(await viewer.evaluate((el) => (window as unknown as { __pdfEl?: Element }).__pdfEl === el)).toBe(true);
  await expect.poll(pane).toBe(ids[3]); // SC-13: the next section
  // The pane goes on following the caret.
  await editorOf(page, 5).click();
  await expect.poll(pane).toBe(ids[4]);
  expect(await viewer.evaluate((el) => (window as unknown as { __pdfEl?: Element }).__pdfEl === el)).toBe(true);
});
