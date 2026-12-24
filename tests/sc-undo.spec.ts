import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { seedSections } from "./helpers/sectionScroll";
import { editorCaughtUp } from "./editor-sync";

const editor = (page: Page, n: number) =>
  page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const slot = (page: Page, id: string) => page.locator(`.section-slot[data-entry="${id}"]`);
const stored = (page: Page, id: string) => page.evaluate((id) => {
  const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
  return (JSON.parse(localStorage.getItem(key)!).entries as { id: string; text: string }[])
    .find((e) => e.id === id)?.text ?? null;
}, id);

type Layout = "pages" | "continuous";
/** The anchor cases run in both layouts and at zoom 50 and 150 as well as 100. */
const CONFIGS: [Layout, number][] = [["pages", 100], ["continuous", 100], ["pages", 50], ["pages", 150], ["continuous", 50], ["continuous", 150]];
async function setLayout(page: Page, layout: Layout, zoom: number) {
  await page.evaluate(([mode, zoom]) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const proj = JSON.parse(localStorage.getItem(key)!);
    proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom, mode };
    localStorage.setItem(key, JSON.stringify(proj));
  }, [layout, zoom] as const);
  await page.reload();
  await expect(page.locator(".section-scroll")).toHaveCount(1, { timeout: 60_000 });
  await expect(editor(page, 1)).toBeVisible({ timeout: 60_000 });
}
const frames = (page: Page, n: number) => page.evaluate((n) => new Promise<void>((done) => {
  const step = (left: number) => (left ? requestAnimationFrame(() => step(left - 1)) : done());
  step(n);
}), n);
/** The writing scroller (never the PDF pane's). */
const scrollerOf = (page: Page) => page.locator(".section-scroll").locator("xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' writer-scroll ')][1]");

type Painted = { f: number; node: number; st: number; id: string | null; top: number | null };
/**
 * Samples every frame just before paint (notes/SC-23b.md): a ResizeObserver made anew in each frame's
 * requestAnimationFrame, so it is the newest observer and runs after the app's own (the window's correction)
 * in the same frame. The scroller is looked up at every read, since a remount replaces it.
 */
async function startPaint(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __paint: Painted[]; __paintRun: number; __paintLoop: number };
    const run = (w.__paintRun = (w.__paintRun || 0) + 1);
    const out: Painted[] = (w.__paint = []);
    w.__paintLoop = 0;
    const nodes = new WeakMap<Element, number>();
    let n = 0;
    let f = 0;
    const read = (): Painted => {
      const sc = document.querySelector(".section-scroll")?.closest(".writer-scroll");
      if (!sc) return { f, node: 0, st: 0, id: null, top: null };
      if (!nodes.has(sc)) nodes.set(sc, ++n);
      const view = sc.getBoundingClientRect();
      for (const s of sc.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")) {
        const r = s.getBoundingClientRect();
        if (r.bottom > view.top) return { f, node: nodes.get(sc)!, st: Math.round(sc.scrollTop), id: s.dataset.entry!, top: r.top - view.top };
      }
      return { f, node: nodes.get(sc)!, st: Math.round(sc.scrollTop), id: null, top: null };
    };
    let host: HTMLElement = document.body;
    for (let i = 0; i < 80; i++) host = host.appendChild(document.createElement("div"));
    host.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none";
    window.addEventListener("error", (e) => { if (w.__paintRun === run && String(e.message).includes("ResizeObserver")) w.__paintLoop += 1; });
    let ro: ResizeObserver | null = null;
    const tick = () => {
      ro?.disconnect();
      if (w.__paintRun !== run) return;
      f += 1;
      ro = new ResizeObserver(() => { if (w.__paintRun === run) out.push(read()); });
      ro.observe(host);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
/** Every painted frame since `startPaint` shows the same section at the view's top, within 2 px of `before`. */
async function expectPaintedHeld(page: Page, before: { id?: string; offset: number }) {
  const { frames: painted, loop } = await page.evaluate(() => {
    const w = window as unknown as { __paint: Painted[]; __paintRun: number; __paintLoop: number };
    w.__paintRun += 1;
    return { frames: w.__paint, loop: w.__paintLoop };
  });
  const off = painted.filter((x) => x.id !== before.id || x.top === null || Math.abs(x.top - before.offset) > 2);
  console.log(`SC-10 painted frames ${painted.length}, scrollers ${new Set(painted.map((x) => x.node)).size}, off ${off.length} ${JSON.stringify(off.slice(0, 4))}`);
  expect(painted.length, "frames sampled").toBeGreaterThan(5);
  expect(loop, "no ResizeObserver change left for the next frame").toBe(0);
  expect(off, "painted frames with another section, or another offset, at the view's top").toEqual([]);
}

async function caretIn(page: Page, n: number) {
  await editor(page, n).locator("p").first().click();
  await editorCaughtUp(editor(page, n));
  await expect(editor(page, n)).toBeFocused();
}

// Wheel the view while the caret stays in its original section.
async function wheelTo(page: Page, id: string) {
  const box = (await scrollerOf(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 24; i++) {
    const visible = await slot(page, id).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = el.closest(".writer-scroll")!.getBoundingClientRect();
      return r.bottom > s.top + 40 && r.top < s.bottom - 40;
    });
    if (visible) return;
    await page.mouse.wheel(0, 900);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  await expect(slot(page, id), "the target section is in view").toBeInViewport();
}

async function replace(page: Page, from: string, to: string, count: number, beforeClick?: () => Promise<void>) {
  await page.getByRole("textbox", { name: "Search project" }).fill(from);
  await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Replace with").fill(to);
  await beforeClick?.();
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(page.locator(".notice")).toContainText(`Replaced ${count}`);
  await page.getByRole("textbox", { name: "Search project" }).fill("");
}

async function pdfBeside(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "Local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "source.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["Source PDF page one"]])),
  });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("source.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.getByRole("region", { name: "PDF: source.pdf" })).toBeVisible();
}

for (const variant of ["a", "a2", "a3"] as const) {
  test(`SC-10 (${variant}): replacing a live non-caret section never writes its old text back`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 2560, height: 1415 });
    const ids = await seedSections(page, {
      count: 8, scroll: true,
      blocks: (i) => [{ type: "paragraph", content: [{ type: "text",
        text: i === 4 || (variant === "a3" && i === 0) ? "A quillwort grows here." : `Section ${i + 1} body text.`,
      }] }],
    });
    if (variant === "a2") await pdfBeside(page);
    await caretIn(page, 1);
    await wheelTo(page, ids[4]);
    await expect(editor(page, 1)).toHaveCount(1);
    await expect(editor(page, 5)).toHaveCount(1);
    await expect(editor(page, 1)).toBeFocused();
    let before: Awaited<ReturnType<typeof viewAnchor>> | null = null;
    await replace(page, "quillwort", "moss", variant === "a3" ? 2 : 1, async () => {
      before = await viewAnchor(page);
      await startPaint(page);
    });
    await expect(editor(page, 5)).toHaveText("A moss grows here.");
    await frames(page, 10);
    await expectPaintedHeld(page, before!);
    await editor(page, 5).locator("p").first().click();
    await editorCaughtUp(editor(page, 5));
    await page.keyboard.press("End");
    await page.keyboard.type("Z");
    await expect.poll(() => stored(page, ids[4]), { timeout: 15_000 }).toContain("Z");
    await page.reload();
    await expect(page.locator(".section-scroll")).toHaveCount(1, { timeout: 60_000 });
    expect(await stored(page, ids[4])).toContain("moss");
    expect(await stored(page, ids[4])).toContain("Z");
    expect(await stored(page, ids[4])).not.toContain("quillwort");
    expect(await stored(page, ids[0])).toBe(variant === "a3" ? "A moss grows here." : "Section 1 body text.");
  });
}

/** The section at the top of the scroller and its offset, in screen pixels. */
async function viewAnchor(page: Page) {
  return scrollerOf(page).evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const slots = [...el.querySelectorAll<HTMLElement>(".section-slot")];
    const slot = slots.find((s) => s.getBoundingClientRect().bottom > top)!;
    return { id: slot.dataset.entry, offset: slot.getBoundingClientRect().top - top };
  });
}
/** Once the remount has settled: the same section at the view's top, within 2 px of where it was (one reading, not a poll). */
async function expectAnchor(page: Page, before: Awaited<ReturnType<typeof viewAnchor>>) {
  await frames(page, 20);
  const after = await viewAnchor(page);
  expect(after.id, "the same section stays at the view's top").toBe(before.id);
  expect(Math.abs(after.offset - before.offset), "the same section stays at the same view offset").toBeLessThanOrEqual(2);
}
const scrollTopOf = (page: Page) => scrollerOf(page).evaluate((el) => el.scrollTop);
/** Whether any of the section's slot is inside the writing scroller's view. */
const onScreen = (page: Page, id: string) => slot(page, id).evaluate((el) => {
  const r = el.getBoundingClientRect();
  const s = el.closest(".writer-scroll")!.getBoundingClientRect();
  return r.bottom > s.top && r.top < s.bottom;
});
/**
 * Scrolls, as a reader's scroll does (the window takes any scroll it did not write as the reader's), until the
 * section's top is `at` px below the view's top (within 30 px). Repeated, since sections mounted on the way change
 * the heights above.
 */
async function scrollSlotTo(page: Page, id: string, at: number) {
  let top = Infinity;
  for (let i = 0; i < 20 && Math.abs(top - at) >= 30; i++) {
    top = await slot(page, id).evaluate((el) => el.getBoundingClientRect().top - el.closest(".writer-scroll")!.getBoundingClientRect().top);
    if (Math.abs(top - at) >= 30) await scrollerOf(page).evaluate((el, dy) => { el.scrollTop += dy; }, top - at);
    await settled(page);
    top = await slot(page, id).evaluate((el) => el.getBoundingClientRect().top - el.closest(".writer-scroll")!.getBoundingClientRect().top);
  }
  expect(Math.abs(top - at), `the section's top rests about ${at} px below the view's top`).toBeLessThan(30);
}
/** Waits until the writing scroller's position has not changed for 5 frames (a smooth wheel has finished). */
const settled = (page: Page) => scrollerOf(page).evaluate((el) => new Promise<void>((done) => {
  let last = el.scrollTop;
  let same = 0;
  let left = 120;
  const step = () => {
    same = el.scrollTop === last ? same + 1 : 0;
    last = el.scrollTop;
    left -= 1;
    if (same >= 5 || left <= 0) done();
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}));
const selectionOf = (page: Page, n: number) =>
  editor(page, n).evaluate((el: any) => {
    const { view, state } = el.editor;
    return { from: state.selection.from as number, to: state.selection.to as number, focused: view.hasFocus() as boolean };
  });
const selectionFrom = (page: Page, n: number) =>
  editor(page, n).evaluate((el) => (el as unknown as { editor: { state: { selection: { from: number } } } }).editor.state.selection.from);

for (const [layout, zoom] of CONFIGS) {
  test(`SC-10 (b) ${layout} ${zoom}%: undoing Move to Fragments restores Section 3 once without moving the view`, async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1415 });
    const ids = await seedSections(page, { count: 40, scroll: true });
    await setLayout(page, layout, zoom);
    await caretIn(page, 3);
    // The view away from the top: Section 3's top 20 px below the view's top.
    await scrollSlotTo(page, ids[2], 20);
    expect(await scrollTopOf(page), "the view starts away from the top").toBeGreaterThan(10);
    const third = editor(page, 3);
    await third.locator("p").first().click({ clickCount: 3 });
    await editorCaughtUp(third);
    const passage = await selectionOf(page, 3);
    await page.getByRole("button", { name: "Move to Fragments" }).click();
    await expect.poll(() => stored(page, ids[2])).toBe("");
    await frames(page, 10);
    const before = await viewAnchor(page);
    await startPaint(page);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(third).toHaveText("Section 3 body text.");
    await expect.poll(() => stored(page, ids[2])).toBe("Section 3 body text.");
    await expect(page.locator('.sidebar-group[data-group="fragments"] .entry-row')).toHaveCount(0);
    // B4: the passage is selected again and has the keyboard.
    await expect.poll(() => selectionOf(page, 3)).toEqual({ ...passage, focused: true });
    await expectAnchor(page, before);
    await expectPaintedHeld(page, before);
  });

  test(`SC-10 (c) ${layout} ${zoom}%: project undo restores another live section without moving the caret's view`, async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1415 });
    const ids = await seedSections(page, { count: 40, scroll: true });
    await setLayout(page, layout, zoom);
    await caretIn(page, 2);
    await expect(editor(page, 4)).toHaveCount(1);
    await replace(page, "Section 4 body", "Restored later", 1);
    await expect.poll(() => stored(page, ids[3])).toBe("Restored later text.");
    await expect(editor(page, 4)).toHaveText("Restored later text.");
    await caretIn(page, 2);
    // Scroll so Section 2 sits 20 px below the view's top: the view is not at the top and the caret's section is on screen.
    await scrollSlotTo(page, ids[1], 20);
    expect(await scrollTopOf(page), "the view starts away from the top").toBeGreaterThan(10);
    expect(await onScreen(page, ids[1]), "the caret's section is on screen").toBe(true);
    await expect(editor(page, 4)).toHaveCount(1);
    const before = await viewAnchor(page);
    await startPaint(page);
    await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
    await expect(editor(page, 4)).toHaveText("Section 4 body text.");
    await expect.poll(() => stored(page, ids[3])).toBe("Section 4 body text.");
    await expectAnchor(page, before);
    await expectPaintedHeld(page, before);
  });

  test(`SC-10 (d) ${layout} ${zoom}%: Cmd+Z with the caret's section out of sight keeps the view and gives the caret back`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 2560, height: 1415 });
    const ids = await seedSections(page, { count: 40, scroll: true });
    await setLayout(page, layout, zoom);
    await caretIn(page, 1);
    await replace(page, "Section 8 body", "Eighth part", 1);
    await expect.poll(() => stored(page, ids[7])).toBe("Eighth part text.");
    await caretIn(page, 1);
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowLeft");
    await editorCaughtUp(editor(page, 1));
    const pos = await selectionFrom(page, 1);
    // The view on Section 8, which the Replace changed; the caret stays in Section 1, out of sight.
    await scrollSlotTo(page, ids[7], 40);
    await expect(editor(page, 8)).toHaveText("Eighth part text.");
    expect(await onScreen(page, ids[0]), "the caret's section is out of sight").toBe(false);
    await expect(editor(page, 1)).toBeFocused();
    const before = await viewAnchor(page);
    await startPaint(page);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editor(page, 8)).toHaveText("Section 8 body text.");
    await expect.poll(() => stored(page, ids[7])).toBe("Section 8 body text.");
    await expect(editor(page, 1)).toBeFocused();
    await expectAnchor(page, before);
    await expectPaintedHeld(page, before);
    expect(await onScreen(page, ids[0]), "the caret's section is still out of sight").toBe(false);
    expect(await selectionFrom(page, 1), "the caret is back where it was").toBe(pos);
  });
}

// COPY-BRIEF ruling for SC-10: with a PDF beside, the split's one entry pane can name another section than the caret's
// (here the pane stays on Section 1 when the caret moves to Section 5). The open editor must never write old text back.
// SC-15 makes the pane follow the caret: after that merge the pane names Section 5 here (see notes/SC-10.md, "For the merge").
test("SC-10 (a4): PDF beside, the split's pane on Section 1 and the caret in Section 5: replacing in 5 and in 1 never writes old text back", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  const ids = await seedSections(page, {
    count: 8, scroll: true,
    blocks: (i) => [{ type: "paragraph", content: [{ type: "text",
      text: i === 4 ? "A quillwort grows here." : i === 0 ? "A sedge grows here." : `Section ${i + 1} body text.` }] }],
  });
  await caretIn(page, 1);
  await pdfBeside(page);
  await caretIn(page, 1);
  await wheelTo(page, ids[4]);
  await caretIn(page, 5);
  const splitKey = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith("personal-word.split."))!);
  const pane = () => page.evaluate((k) => (JSON.parse(localStorage.getItem(k)!).panes as { kind?: string; id?: string }[])
    .filter((x) => x.id && !("sourceId" in x)).map((x) => x.id), splitKey);
  console.log(`SC-10 (a4) the split's entry pane: ${JSON.stringify(await pane())}, caret in ${ids[4]}`);
  // SC-15 (T1067): the split's pane follows the caret, so it names Section 5 here (SC-10's merge note).
  await expect.poll(pane, { message: "the split's pane follows the caret to Section 5" }).toEqual([ids[4]]);
  await expect(editor(page, 1)).toHaveCount(1);
  await replace(page, "quillwort", "moss", 1);
  await expect(editor(page, 5)).toHaveText("A moss grows here.");
  await editor(page, 5).locator("p").first().click();
  await editorCaughtUp(editor(page, 5));
  await page.keyboard.press("End");
  await page.keyboard.type("Z");
  await expect.poll(() => stored(page, ids[4]), { timeout: 15_000 }).toContain("Z");
  await replace(page, "sedge", "rush", 1);
  await expect(editor(page, 1)).toHaveText("A rush grows here.");
  await editor(page, 1).locator("p").first().click();
  await editorCaughtUp(editor(page, 1));
  await page.keyboard.press("End");
  await page.keyboard.type("Y");
  await expect.poll(() => stored(page, ids[0]), { timeout: 15_000 }).toContain("Y");
  await page.reload();
  await expect(page.locator(".section-scroll")).toHaveCount(1, { timeout: 60_000 });
  expect(await stored(page, ids[4])).toBe("A moss grows here.Z");
  expect(await stored(page, ids[0])).toBe("A rush grows here.Y");
});

const rowOf = (page: Page, n: number) =>
  page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').filter({ hasText: new RegExp(`^Section ${n}$`) });
// SC-10b: deleting a live section without the caret no longer reloads every editor. Its editor, made to write after
// the deletion and again after Undo brings the section back, never writes its text back; (f2): the same with a PDF
// beside and the split's pane on the deleted section (that one still reloads, as before SC-10); (f3): undone with
// Cmd+Z in the caret's section instead of the notice (that undo reloads nothing either).
for (const variant of ["f", "f2", "f3"] as const) {
  test(`SC-10b (${variant}): a deleted live section without the caret${variant === "f2" ? ", the split's pane on it," : ""} never writes its text back, before or after ${variant === "f3" ? "Cmd+Z" : "Undo"}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 2560, height: 1415 });
    const ids = await seedSections(page, {
      count: 8, scroll: true,
      blocks: (i) => [{ type: "paragraph", content: [{ type: "text", text: i === 4 ? "A quillwort grows here." : `Section ${i + 1} body text.` }] }],
    });
    if (variant === "f2") {
      await wheelTo(page, ids[4]);
      await caretIn(page, 5);
      await pdfBeside(page);
    }
    await caretIn(page, 1);
    await wheelTo(page, ids[4]);
    await expect(editor(page, 5)).toHaveCount(1);
    await expect(editor(page, 1)).toBeFocused();
    if (variant === "f2") {
      const splitKey = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith("personal-word.split."))!);
      const pane = await page.evaluate((k) => (JSON.parse(localStorage.getItem(k)!).panes as { id?: string }[])
        .filter((x) => x.id && !("sourceId" in x)).map((x) => x.id), splitKey);
      // SC-15 (T1067): the split's pane follows the caret, so it can no longer stay on Section 5 while the caret is in
      // Section 1; (f2) is now (f) with a PDF beside (the deleted section is in neither the pane nor the caret).
      expect(pane, "the split's pane follows the caret to Section 1").toEqual([ids[0]]);
    }
    type Tagged = { commands: { insertContent(t: string): boolean }; isDestroyed: boolean; __sc10b?: string };
    const old = await editor(page, 5).evaluateHandle((el) => (el as unknown as { editor: Tagged }).editor);
    await editor(page, 1).evaluate((el) => { (el as unknown as { editor: Tagged }).editor.__sc10b = "caret"; });
    // What the old editor did when told to write: it was destroyed, it threw (no view), or it ran its command.
    const writeOld = () => old.evaluate((e) => {
      if (e.isDestroyed) return "destroyed";
      try { e.commands.insertContent(" STALE"); return "ran"; } catch { return "threw"; }
    });
    await editor(page, 5).evaluate((el) => { (el as unknown as { editor: Tagged }).editor.__sc10b = "old"; });
    await rowOf(page, 5).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await expect(rowOf(page, 5)).toHaveCount(0);
    const afterDelete = await writeOld();
    await frames(page, 10);
    await expect.poll(() => stored(page, ids[4]), { message: "the deleted section is not written back", timeout: 15_000 }).toBeNull();
    // Since SC-15 the pane follows the caret, so (f2)'s deleted section is not the pane's either: nothing reloads there too.
    expect(await editor(page, 1).evaluate((el) => (el as unknown as { editor: Tagged }).editor.__sc10b), "the caret's editor was not reloaded").toBe("caret");
    if (variant === "f3") {
      await caretIn(page, 1);
      await page.keyboard.press("Meta+z");
    } else await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
    await expect(rowOf(page, 5)).toHaveCount(1);
    const afterUndo = await writeOld();
    console.log(`SC-10b (${variant}) the old Section 5 editor told to write: after the deletion ${afterDelete}, after the undo ${afterUndo}`);
    if (variant === "f3") {
      expect(await editor(page, 1).evaluate((el) => (el as unknown as { editor: Tagged }).editor.__sc10b), "the caret's editor was not reloaded by the undo").toBe("caret");
    }
    await frames(page, 10);
    await expect(editor(page, 5)).toHaveText("A quillwort grows here.");
    expect(await editor(page, 5).evaluate((el) => (el as unknown as { editor: Tagged }).editor.__sc10b), "Section 5 came back with a new editor").toBeUndefined();
    await expect.poll(() => stored(page, ids[4]), { timeout: 15_000 }).toBe("A quillwort grows here.");
    await editor(page, 5).locator("p").first().click();
    await editorCaughtUp(editor(page, 5));
    await page.keyboard.press("End");
    await page.keyboard.type("Z");
    await expect.poll(() => stored(page, ids[4]), { timeout: 15_000 }).toContain("Z");
    await page.reload();
    await expect(page.locator(".section-scroll")).toHaveCount(1, { timeout: 60_000 });
    expect(await stored(page, ids[4])).toBe("A quillwort grows here.Z");
    expect(await stored(page, ids[0])).toBe("Section 1 body text.");
  });
}
// Coordinator (#5735): undo of a deleted section remounts every editor too. The view stays where the writer was,
// with the section deleted above the view or in it.
for (const layout of ["pages", "continuous"] as Layout[]) {
  for (const [where, n] of [["above the view", 10], ["in view", 20]] as [string, number][]) {
    test(`SC-10 (e) ${layout}: undoing the deletion of a section ${where} keeps the view`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 2560, height: 1415 });
      const ids = await seedSections(page, { count: 40, scroll: true });
      await setLayout(page, layout, 100);
      await scrollSlotTo(page, ids[18], 40);
      await rowOf(page, n).click({ button: "right" });
      await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
      await expect(rowOf(page, n)).toHaveCount(0);
      await frames(page, 20);
      const before = await viewAnchor(page);
      await startPaint(page);
      await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
      await expect(rowOf(page, n)).toHaveCount(1);
      await expect.poll(() => stored(page, ids[n - 1])).toBe(`Section ${n} body text.`);
      await expectAnchor(page, before);
      await expectPaintedHeld(page, before);
      if (where === "in view") expect(await onScreen(page, ids[n - 1]), "the restored section is back in view").toBe(true);
    });
  }
}
