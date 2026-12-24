import { test, expect, type Page } from "@playwright/test";
import { seedSections, watchWrites, writeKind, writesSince, writeMark } from "./helpers/sectionScroll";

// SC-23: in "Scroll through sections" a sidebar row brings its section's top to the view's top and puts the caret at
// its start (SD7), with one scroll once the section's editor is ready: the view is either where it was or at the
// section, never in between. A second row clicked before the first is ready replaces it. Nothing is written by it.
// The setting has no row until SC-18, so these tests store it in the project, as SC-3's helper does.
// The races before "ready" (deletion, a project switch, stale registrations) are driven in src/editor/reveal.test.ts.

type Layout = "pages" | "continuous";
const slot = (page: Page, id: string) => page.locator(`.section-slot[data-entry="${id}"]`);
const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const rowOf = (page: Page, n: number) =>
  page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').filter({ hasText: new RegExp(`^Section ${n}$`) });
const bold = (page: Page) => page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: /^Bold\b/ });
const pageCount = (page: Page) => page.getByLabel("Page count");
const words = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}w${i}`).join(" ");
const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

/** Section 30 starts in bold and runs to several sheets; the rest are one line. */
const blocks = (i: number) =>
  i === 29
    ? [
        { type: "paragraph", content: [{ type: "text", text: "Section 30 begins in bold.", marks: [{ type: "bold" }] }] },
        ...Array.from({ length: 8 }, (_, k) => p(words(120, `t${k}`))),
      ]
    : [p(`Section ${i + 1} body text.`)];

async function setLayout(page: Page, layout: Layout) {
  if (layout === "pages") return;
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const proj = JSON.parse(localStorage.getItem(key)!);
    proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom: 100, mode: "continuous" };
    localStorage.setItem(key, JSON.stringify(proj));
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
}

/** Waits until the scroller's place, its height and the number of live editors have not changed for 10 frames. */
async function settleView(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => {
    const scroller = document.querySelector(".writer-scroll")!;
    let last = "";
    let still = 0;
    const started = performance.now();
    const tick = () => {
      const now = `${scroller.scrollTop}:${scroller.scrollHeight}:${document.querySelectorAll(".section-slot .ProseMirror").length}`;
      still = now === last ? still + 1 : 0;
      last = now;
      if (still >= 10 || performance.now() - started > 8_000) done();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}

/** A slot's top relative to the scroller's visible top. */
const topOf = (page: Page, id: string) =>
  page.evaluate((id) => {
    const sc = document.querySelector(".writer-scroll")!;
    return document.querySelector(`.section-slot[data-entry="${id}"]`)!.getBoundingClientRect().top - sc.getBoundingClientRect().top;
  }, id);

/**
 * Samples, every frame, the top of the section at the view's top now (the "before" block) and of the targets.
 * Returns the id of the before block.
 */
async function startSampler(page: Page, targets: string[]): Promise<string> {
  return page.evaluate((targets) => {
    const w = window as unknown as { __samples: Record<string, number>[]; __sampling: number };
    const sc = document.querySelector(".writer-scroll")!;
    const view = sc.getBoundingClientRect().top;
    const before = [...document.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")]
      .find((s) => s.getBoundingClientRect().bottom > view + 1)!.dataset.entry!;
    const ids = [before, ...targets];
    const samples: Record<string, number>[] = (w.__samples = []);
    const run = (w.__sampling = (w.__sampling || 0) + 1);
    const tick = () => {
      if (w.__sampling !== run) return;
      const base = sc.getBoundingClientRect().top;
      const row: Record<string, number> = {};
      for (const id of ids) {
        const s = document.querySelector(`.section-slot[data-entry="${id}"]`);
        if (s) row[id] = s.getBoundingClientRect().top - base;
      }
      row.st = sc.scrollTop;
      row.sh = sc.scrollHeight;
      samples.push(row);
      requestAnimationFrame(tick);
    };
    tick();
    return before;
  }, targets);
}
const stopSampler = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __samples: Record<string, number>[]; __sampling: number };
    w.__sampling += 1;
    return w.__samples;
  });

/**
 * Every frame shows either the view as it was (the before block at its first offset) or the target at its final
 * place, and once at the target it never goes back: one move, no second jump after the editor mounts.
 */
function oneMove(samples: Record<string, number>[], before: string, target: string, finalTop: number) {
  const start = samples[0][before];
  const phases = samples.map((s) =>
    Math.abs((s[target] ?? Infinity) - finalTop) <= 2 ? "after" : Math.abs(s[before] - start) <= 2 ? "before" : "between");
  const between = phases.indexOf("between");
  expect(between, `frame ${between} is neither the old view nor the target: ${JSON.stringify(samples.slice(0, between + 3))}`).toBe(-1);
  const first = phases.indexOf("after");
  expect(first, "the target arrives").toBeGreaterThanOrEqual(0);
  expect(phases.slice(first).every((x) => x === "after"), `went back after arriving: ${phases.join(",")}`).toBe(true);
  return { frames: samples.length, waited: first };
}

const caretAt = (page: Page, n: number) =>
  editorOf(page, n).evaluate((el) => {
    const view = (el as unknown as { editor: { view: { hasFocus(): boolean; state: { selection: { from: number; empty: boolean } } } } }).editor.view;
    return { focus: view.hasFocus() && document.activeElement === el, from: view.state.selection.from, empty: view.state.selection.empty };
  });

async function open(page: Page, layout: Layout, count = 40) {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await watchWrites(page);
  const ids = await seedSections(page, { count, scroll: true, blocks });
  await setLayout(page, layout);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  return ids;
}

for (const layout of ["pages", "continuous"] as Layout[]) {
  test.describe(layout === "pages" ? "Page view" : "continuous view", () => {
    test("a sidebar row brings Section 30's top into view with the caret at its start, then back to Section 2; nothing written", async ({ page }) => {
      test.setTimeout(240_000);
      const ids = await open(page, layout);
      await slot(page, ids[1]).getByText("Section 2 body text.").click();
      await expect(editorOf(page, 2)).toBeFocused();
      await expect(bold(page)).toHaveAttribute("aria-pressed", "false");
      await settleView(page);
      await expect(slot(page, ids[29]).locator(".section-placeholder")).toHaveCount(1); // far away, not live yet
      const mark = await writeMark(page);
      const left = await topOf(page, ids[1]);
      const caret = await caretAt(page, 2);

      const before = await startSampler(page, [ids[29]]);
      await rowOf(page, 30).click();
      await expect(editorOf(page, 30)).toBeFocused();
      await settleView(page);
      const there = oneMove(await stopSampler(page), before, ids[29], 0);
      console.log(`SC-23 ${layout}: Section 2 -> 30 over ${there.frames} frames, the view still for ${there.waited}`);
      expect(Math.abs(await topOf(page, ids[29])), "Section 30's top at the view's top").toBeLessThanOrEqual(2);
      expect(await caretAt(page, 30)).toEqual({ focus: true, from: 1, empty: true });
      await expect(page.locator(".breadcrumb-title")).toHaveText("Section 30");
      await expect(bold(page)).toHaveAttribute("aria-pressed", "true");
      // Section 30's own pages (the current number follows the whole scroller until SC-11: not checked here).
      if (layout === "pages") await expect(pageCount(page)).toHaveText(/^Section page \d of [2-9]$/);
      await expect(slot(page, ids[1]).locator(".ProseMirror")).toHaveCount(0); // Section 2 went out of the live set
      expect((await writesSince(page, mark)).filter((w) => writeKind(w.key) !== "ui")).toEqual([]);

      // The return journey (R6): Section 2 where it was left (A5), its text as it was, the caret where it was.
      const back = await startSampler(page, [ids[1]]);
      await rowOf(page, 2).click();
      await expect(editorOf(page, 2)).toBeFocused();
      await settleView(page);
      oneMove(await stopSampler(page), back, ids[1], left);
      expect(Math.abs((await topOf(page, ids[1])) - left)).toBeLessThanOrEqual(2);
      expect(await caretAt(page, 2)).toEqual(caret);
      await expect(editorOf(page, 2)).toHaveText("Section 2 body text.");
      await expect(page.locator(".breadcrumb-title")).toHaveText("Section 2");
      await expect(bold(page)).toHaveAttribute("aria-pressed", "false");
      if (layout === "pages") await expect(pageCount(page)).toHaveText("Section page 1 of 1");
      // Released: Section 30 is neither the caret's nor pinned, so it leaves the live set.
      await expect(slot(page, ids[29]).locator(".section-placeholder")).toHaveCount(1, { timeout: 10_000 });
      expect((await writesSince(page, mark)).filter((w) => writeKind(w.key) !== "ui")).toEqual([]);
    });

    test("Section 35 then at once Section 5: the first is replaced and the view ends on Section 5 only", async ({ page }) => {
      test.setTimeout(240_000);
      const ids = await open(page, layout);
      await slot(page, ids[1]).getByText("Section 2 body text.").click();
      await settleView(page);
      const before = await startSampler(page, [ids[34], ids[4]]);
      // Both clicks in one task, so the first request (Section 35, not live) is still waiting when the second comes.
      await page.evaluate(() => {
        const row = (n: number) => [...document.querySelectorAll<HTMLElement>('.sidebar-group[data-group="manuscript"] .entry-row .entry-main')]
          .find((el) => el.textContent?.trim() === `Section ${n}`)!;
        row(35).click();
        row(5).click();
      });
      await expect(editorOf(page, 5)).toBeFocused();
      await settleView(page);
      await page.waitForTimeout(500);
      await settleView(page);
      const samples = await stopSampler(page);
      oneMove(samples, before, ids[4], 0);
      expect(samples.some((s) => Math.abs((s[ids[34]] ?? Infinity)) <= 2), "the view never stopped on Section 35").toBe(false);
      expect(Math.abs(await topOf(page, ids[4]))).toBeLessThanOrEqual(2);
      expect(await caretAt(page, 5)).toEqual({ focus: true, from: 1, empty: true });
      await expect(page.locator(".breadcrumb-title")).toHaveText("Section 5");
      // Section 35's pin was released: it is not kept live.
      await expect(slot(page, ids[34]).locator(".section-placeholder")).toHaveCount(1, { timeout: 10_000 });
    });

    test("the current section, an adjacent live one, and A then B then A between live sections", async ({ page }) => {
      test.setTimeout(240_000);
      const ids = await open(page, layout);
      await slot(page, ids[1]).getByText("Section 2 body text.").click();
      await settleView(page);
      // The current section, with the view moved off its top and the caret in its text.
      await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop += 37; });
      await settleView(page);
      // Back into the text, not on into Section 3: the click left the caret at the section's end.
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await settleView(page);
      await page.waitForTimeout(300); // its place is noted at rest
      await expect(editorOf(page, 2)).toBeFocused();
      const left = await topOf(page, ids[1]);
      const caret = await caretAt(page, 2);
      await rowOf(page, 2).click();
      await expect(editorOf(page, 2)).toBeFocused();
      await settleView(page);
      // A5: the writer has not left this section: its row moves nothing.
      expect(Math.abs((await topOf(page, ids[1])) - left)).toBeLessThanOrEqual(2);
      expect(await caretAt(page, 2)).toEqual(caret);
      // The adjacent section, already live.
      const before = await startSampler(page, [ids[2]]);
      await rowOf(page, 3).click();
      await expect(editorOf(page, 3)).toBeFocused();
      await settleView(page);
      oneMove(await stopSampler(page), before, ids[2], 0);
      expect(Math.abs(await topOf(page, ids[2]))).toBeLessThanOrEqual(2);
      expect(await caretAt(page, 3)).toEqual({ focus: true, from: 1, empty: true });
      // A then B then A, all live, in one task: the view and the caret end on A.
      await page.evaluate(() => {
        const row = (n: number) => [...document.querySelectorAll<HTMLElement>('.sidebar-group[data-group="manuscript"] .entry-row .entry-main')]
          .find((el) => el.textContent?.trim() === `Section ${n}`)!;
        row(4).click();
        row(6).click();
        row(4).click();
      });
      await expect(editorOf(page, 4)).toBeFocused();
      await settleView(page);
      expect(Math.abs(await topOf(page, ids[3]))).toBeLessThanOrEqual(2);
      expect(await caretAt(page, 4)).toEqual({ focus: true, from: 1, empty: true });
      await expect(page.locator(".breadcrumb-title")).toHaveText("Section 4");
      await expect(editorOf(page, 6)).toHaveText("Section 6 body text.");
    });

    test("the caret's own section from the far end, settled: its row brings it back to where it was left, the caret kept", async ({ page }) => {
      test.setTimeout(240_000);
      const ids = await open(page, layout);
      await slot(page, ids[1]).getByText("Section 2 body text.").click();
      await settleView(page);
      const left = await topOf(page, ids[1]);
      const caret = await caretAt(page, 2);
      await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await settleView(page);
      await page.waitForTimeout(300);
      await settleView(page);
      expect(await topOf(page, ids[1])).toBeLessThan(-1000); // far above the view
      await expect(slot(page, ids[1]).locator(".ProseMirror")).toHaveCount(1); // kept live as the caret's
      const before = await startSampler(page, [ids[1]]);
      await rowOf(page, 2).click();
      await expect(editorOf(page, 2)).toBeFocused();
      await settleView(page);
      oneMove(await stopSampler(page), before, ids[1], left);
      expect(Math.abs((await topOf(page, ids[1])) - left)).toBeLessThanOrEqual(2);
      expect(await caretAt(page, 2)).toEqual(caret);
    });
  });
}

test("continuous view: the last short section comes as far up as the scroll range allows, the caret at its start", async ({ page }) => {
  test.setTimeout(240_000);
  const ids = await open(page, "continuous");
  await slot(page, ids[1]).getByText("Section 2 body text.").click();
  await settleView(page);
  const before = await startSampler(page, [ids[39]]);
  await rowOf(page, 40).click();
  await expect(editorOf(page, 40)).toBeFocused();
  await settleView(page);
  const finalTop = await topOf(page, ids[39]);
  oneMove(await stopSampler(page), before, ids[39], finalTop);
  const range = await page.locator(".writer-scroll").evaluate((el) => ({ top: el.scrollTop, max: el.scrollHeight - el.clientHeight, height: el.clientHeight }));
  console.log(`SC-23 last section: top ${finalTop.toFixed(1)} px in a ${range.height} px view; scrollTop ${range.top} of ${range.max}`);
  expect(finalTop, "clamped: at the bottom of the range, or at the top").toBeGreaterThanOrEqual(-2);
  expect(finalTop < 2 || Math.abs(range.top - range.max) <= 1, "either at the view's top or the range's end").toBe(true);
  expect(await caretAt(page, 40)).toEqual({ focus: true, from: 1, empty: true });
});

test("continuous view: scrolled to the end by hand, the view stays at the end while the sections there mount", async ({ page }) => {
  // Found by SC-23: bodies mounting together drew briefly empty inside their commit, the browser clamped the
  // scroll position to the shorter range, and the clamp's scroll event was taken as the reader's.
  test.setTimeout(240_000);
  const ids = await open(page, "continuous");
  await slot(page, ids[1]).getByText("Section 2 body text.").click();
  await settleView(page);
  const before = await startSampler(page, [ids[39]]);
  const end = await page.locator(".writer-scroll").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  });
  await settleView(page);
  await page.waitForTimeout(300);
  await settleView(page);
  const samples = await stopSampler(page);
  const range = await page.locator(".writer-scroll").evaluate((el) => ({ top: el.scrollTop, max: el.scrollHeight - el.clientHeight }));
  console.log(`SC-23 end by hand: wrote ${end}, now ${range.top} of ${range.max}; scrollTop by frame ${samples.map((s) => s.st).join(",")}`);
  expect(samples.filter((s) => s.st !== 0).every((s) => Math.abs(s.st - end) <= 1), "the view never left the end").toBe(true);
  expect(Math.abs(range.top - range.max)).toBeLessThanOrEqual(1);
  expect(before).toBe(ids[0]);
});

test("mode off: a sidebar row opens the section in the single editor, as before", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 40, blocks });
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await rowOf(page, 30).click();
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await expect(editor).toContainText("Section 30 begins in bold.");
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 30");
  await expect(page.locator(".section-scroll")).toHaveCount(0);
});
