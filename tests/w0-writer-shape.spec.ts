import { test, expect, type Page } from "@playwright/test";
import { create, dense, seedBlocks, setPageView, setZoom } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";
import { setRulerBox } from "./helpers/documentSetup";
import { addSection, row } from "./helpers/sidebar";

// Wave 0 guard for the Writer chain (card W0-1). Every move of code out of src/Writer.tsx keeps these green:
// (a) the order of the writer's elements, (b) the formatting bar follows a caret that only moves,
// (c) one pane keeps its editor node and typing history through layout changes, (d) at half size the margin
// marker, the first line and the text's new edge are found together, (t) the transition group.

const setRuler = (page: Page, which: "Ruler" | "Side ruler", on: boolean) =>
  setRulerBox(page, which === "Ruler" ? "rulerTop" : "rulerSide", on);
const editorBox = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

/** The first class of each element child of .writer, .writer-scroll, .editor-viewport and .editor-paper
 * (a run of one class counts once), and the number of .ProseMirror inside that .writer. */
async function shape(page: Page) {
  return page.evaluate(() => {
    const scroll = document.querySelector(".writer-scroll")!;
    const writer = scroll.closest(".writer")!;
    const names = (parent: Element | null) => {
      const out: string[] = [];
      for (const child of Array.from(parent?.children ?? [])) {
        const name = child.classList[0] ?? child.tagName.toLowerCase();
        if (out[out.length - 1] !== name) out.push(name);
      }
      return out;
    };
    return {
      writer: names(writer),
      scroll: names(scroll),
      viewport: names(scroll.querySelector(".editor-viewport")),
      paper: names(scroll.querySelector(".editor-paper")),
      prosemirrors: writer.querySelectorAll(".ProseMirror").length,
    };
  });
}

test("the writer's elements keep their order", async ({ page }) => {
  await create(page, "Shape fixture");
  await setPageView(page, false);
  const editor = editorBox(page);
  await editor.fill("Shape words.");
  const found: Record<string, unknown> = {};

  found.continuous = await shape(page);

  await setPageView(page, true);
  await setRuler(page, "Ruler", true);
  await setRuler(page, "Side ruler", true);
  await expect(page.locator(".document-ruler")).toBeVisible();
  found.pagedRulers = await shape(page);
  await setRuler(page, "Ruler", false);
  await setRuler(page, "Side ruler", false);

  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(page.getByRole("search", { name: "Find in this section" })).toBeVisible();
  found.find = await shape(page);
  await page.keyboard.press("Escape");

  await addSection(page, "Two");
  await row(page, "Opening").click();
  await row(page, "Two").hover();
  await page.getByRole("button", { name: "Open Two beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".writer.split-toolbar > .format-bar")).toHaveCount(1);
  await expect(page.locator(".split-pane .writer > .format-bar")).toHaveCount(0);
  found.split = await shape(page);

  // The arrays the untouched tree gave (card W0-1, 2026-12-14). A move that changes the DOM order fails here.
  expect(found).toEqual({
    continuous: {
      writer: ["format-bar", "writer-scroll"],
      scroll: ["editor-viewport"],
      viewport: ["span", "editor-paper"],
      paper: ["div"],
      prosemirrors: 1,
    },
    pagedRulers: {
      writer: ["format-bar", "writer-scroll"],
      scroll: ["editor-viewport"],
      viewport: ["span", "ruler-strip", "editor-paper"],
      paper: ["page-sheet", "page-label", "page-edge", "side-ruler", "div"],
      prosemirrors: 1,
    },
    find: {
      writer: ["format-bar", "find-bar", "writer-scroll"],
      scroll: ["editor-viewport"],
      viewport: ["span", "editor-paper"],
      paper: ["page-sheet", "page-label", "page-edge", "div"],
      prosemirrors: 1,
    },
    // Split view: the one bar sits in .writer.split-toolbar, so a pane's .writer holds only the scroller.
    split: {
      writer: ["writer-scroll"],
      scroll: ["editor-viewport"],
      viewport: ["span", "editor-paper"],
      paper: ["page-sheet", "page-label", "page-edge", "div"],
      prosemirrors: 1,
    },
  });
});

test("one pane keeps its editor node and typing history through layout changes", async ({ page }) => {
  await create(page, "One pane node");
  await setPageView(page, false);
  const editor = editorBox(page);
  await editor.evaluate((el) => el.setAttribute("data-w0", "1"));
  await editor.click();
  await page.keyboard.type("one");
  await expect(editor).toHaveText("one");
  const kept = async (step: string) => {
    const now = await page.evaluate(() => ({
      attr: document.querySelector(".ProseMirror")?.getAttribute("data-w0"),
      count: document.querySelectorAll(".ProseMirror").length,
    }));
    expect(now, step).toEqual({ attr: "1", count: 1 });
  };
  await setPageView(page, true);
  await kept("page view on");
  await setRuler(page, "Ruler", true);
  await kept("top ruler on");
  await setRuler(page, "Ruler", false);
  await kept("top ruler off");
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.press("ControlOrMeta+Shift+f");
  await expect(page.locator(".writer[data-focus-toolbar]")).toHaveCount(1);
  await kept("focus mode on");
  await page.keyboard.press("ControlOrMeta+Shift+f");
  await expect(page.locator(".writer[data-focus-toolbar]")).toHaveCount(0);
  await kept("focus mode off");
  await page.keyboard.press("ControlOrMeta+f");
  await expect(page.getByRole("search", { name: "Find in this section" })).toBeVisible();
  await kept("find open");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("search", { name: "Find in this section" })).toHaveCount(0);
  await kept("find closed");
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).toHaveText("");
});

test("at half size the margin marker, the first line and the text's new edge are found together", async ({
  page,
}) => {
  await create(page, "Half size ruler");
  await setPageView(page, true);
  await setRuler(page, "Ruler", true);
  await setZoom(page, 50);
  const editor = editorBox(page);
  await editor.fill("Half size words in the first line.");
  const slider = page.getByRole("slider", { name: "Adjust left page margin" });
  await expect(slider).toBeVisible();
  const boxes = () =>
    page.evaluate(() => {
      const rect = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(".ProseMirror p")!);
      return {
        slider: rect(
          document.querySelector('[role="slider"][aria-label="Adjust left page margin"]')!.getBoundingClientRect(),
        ),
        line: rect(range.getClientRects()[0]),
        scroll: rect(document.querySelector(".writer-scroll")!.getBoundingClientRect()),
        window: { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
      };
    });
  type Box = { left: number; top: number; right: number; bottom: number };
  const inside = (inner: Box, outer: Box) =>
    inner.left >= outer.left - 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.bottom <= outer.bottom + 0.5;
  const start = await slider.getAttribute("aria-valuenow");
  await slider.focus();
  const before = await boxes();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  // The value has changed from where it started and has stopped changing.
  await expect
    .poll(async () => {
      const a = await slider.getAttribute("aria-valuenow");
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      return a !== start && a === (await slider.getAttribute("aria-valuenow"));
    })
    .toBe(true);
  const after = await boxes();
  for (const [label, b] of [["before", before], ["after", after]] as const) {
    expect(inside(b.slider, b.scroll), `${label}: marker inside the scroller`).toBe(true);
    expect(inside(b.line, b.scroll), `${label}: first line inside the scroller`).toBe(true);
    expect(inside(b.slider, b.window), `${label}: marker inside the window`).toBe(true);
    expect(inside(b.line, b.window), `${label}: first line inside the window`).toBe(true);
  }
  expect(await slider.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  const markerMoved = after.slider.left - before.slider.left;
  const lineMoved = after.line.left - before.line.left;
  expect(markerMoved).toBeGreaterThan(0);
  expect(Math.abs(lineMoved - markerMoved)).toBeLessThanOrEqual(1);
});

// ---- Group "transition" ----

// Ceilings were measured as the highest of five reloads plus 2 frames, per browser (a stated margin, so an unchanged
// tree does not fail on jitter); the test now samples two reloads.
const TRANSITION_CEILING = { noBarFrames: 2, wrongTotalFrames: 4 } as const;

/** Installs a per-frame sampler that runs only after a reload that set sessionStorage "w0.sample". */
async function installSampler(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("w0.sample") !== "1") return;
    const w = window as any;
    w.__w0 = { done: false };
    const frames: { editor: boolean; bar: boolean; total: number | null }[] = [];
    const tick = () => {
      const text = document.querySelector('[aria-label="Page count"]')?.textContent ?? "";
      const m = text.match(/of (\d+)/);
      frames.push({
        editor: !!document.querySelector('[aria-label="Writing editor"]'),
        bar: !!document.querySelector(".format-bar"),
        total: m ? Number(m[1]) : null,
      });
      const last = frames.slice(-10);
      const steady = last.length === 10 && last[0].total !== null && last.every((f) => f.total === last[0].total);
      if (steady || frames.length > 1200) {
        const settled = steady ? last[0].total : null;
        w.__w0 = {
          done: true,
          settled,
          frames: frames.length,
          noBarFrames: frames.filter((f) => f.editor && !f.bar).length,
          wrongTotalFrames: frames.filter((f) => f.total !== null && f.total !== settled).length,
        };
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

test("a reload that reopens a long section paints the editor with its bar and its page total at once (t1)", async ({
  page,
}) => {
  await installSampler(page);
  await create(page, "Transition t1");
  await seedBlocks(page, dense(60));
  await setPageView(page, true);
  const runs: { noBarFrames: number; wrongTotalFrames: number; settled: number; frames: number }[] = [];
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => sessionStorage.setItem("w0.sample", "1"));
    await page.reload();
    await page.waitForFunction(() => (window as any).__w0?.done === true, undefined, { timeout: 30_000 });
    runs.push(await page.evaluate(() => (window as any).__w0));
    await page.evaluate(() => sessionStorage.removeItem("w0.sample"));
  }
  for (const run of runs) expect(run.settled, "the footer settled on a page total").toBeGreaterThanOrEqual(3);
  expect(Math.max(...runs.map((r) => r.noBarFrames)), "frames with the editor and no bar").toBeLessThanOrEqual(
    TRANSITION_CEILING.noBarFrames,
  );
  expect(Math.max(...runs.map((r) => r.wrongTotalFrames)), "frames with an unsettled page total").toBeLessThanOrEqual(
    TRANSITION_CEILING.wrongTotalFrames,
  );
});

/** The three values a round trip is judged by (master Decision 21). */
async function readPlace(page: Page) {
  return page.evaluate(() => {
    const editor = document.querySelector<any>('[aria-label="Writing editor"]');
    const sel = editor?.editor?.state.selection;
    const bold = Array.from(document.querySelectorAll<HTMLElement>("button")).find(
      (b) => b.getAttribute("aria-label") === "Bold (⌘B)",
    );
    return {
      anchor: sel?.anchor ?? null,
      head: sel?.head ?? null,
      boldPressed: bold?.getAttribute("aria-pressed") ?? null,
    };
  });
}

/** A project whose second paragraph holds a word that is bold, with the caret moved back into it by arrow keys. */
async function boldCaretFixture(page: Page, title: string) {
  await create(page, title);
  await setPageView(page, true);
  await addSection(page, "Two");
  await row(page, "Opening").click();
  const editor = editorBox(page);
  await editor.click();
  await page.keyboard.type("First paragraph.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second ");
  await page.keyboard.press("ControlOrMeta+b");
  await page.keyboard.type("bolded");
  await page.keyboard.press("ControlOrMeta+b");
  await page.keyboard.type(" tail");
  await expect(editor).toContainText("Second bolded tail");
  // MAC-1: the editor has read the typed text before the arrow keys: sent sooner, they move the page's caret and the
  // editor's pending read of the typing puts its caret back at the end (seen 4 of 6 times on the Apple silicon Mac).
  await editorCaughtUp(editor);
  // " tail" is five characters; two more steps put the caret inside "bolded".
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowLeft");
  await editorCaughtUp(editor);
  await expect(page.getByRole("button", { name: "Bold (⌘B)", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  return editor;
}

test("a second pane opened and closed, and Find opened and closed, give the writer's place back (t2)", async ({
  page,
}) => {
  await boldCaretFixture(page, "Transition t2");
  const before = await readPlace(page);
  await row(page, "Two").hover();
  await page.getByRole("button", { name: "Open Two beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(1);
  const afterPane = await readPlace(page);
  // Find answers only while the editor has focus: give it focus (its own focus() keeps the selection), then open and close Find.
  await editorBox(page).evaluate((el) => (el as any).editor.commands.focus());
  await editorCaughtUp(editorBox(page));
  await page.keyboard.press("ControlOrMeta+f");
  await expect(page.getByRole("search", { name: "Find in this section" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("search", { name: "Find in this section" })).toHaveCount(0);
  const after = await readPlace(page);
  // Kept today, in both browsers: the selection and the pressed Bold. Not asserted: the focused element after the
  // pane closes (it is the page body, not the editor; see "Today's behaviour" in the notes).
  expect(before).toEqual({ anchor: 30, head: 30, boldPressed: "true" });
  expect(afterPane).toEqual(before);
  expect(after).toEqual(before);
});

test("switching sections from the sidebar and back brings the same section and its text back (t3)", async ({
  page,
}) => {
  await boldCaretFixture(page, "Transition t3");
  await row(page, "Two").click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Two");
  await row(page, "Opening").click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Opening");
  // The caret, the line on screen and the keyboard also come back (0.8.0, card A3): asserted in place-return.spec.ts.
  // A mark held for the next letter is not kept, so not asserted.
  await expect(editorBox(page)).toContainText("First paragraph.");
  await expect(editorBox(page)).toContainText("Second bolded tail");
  await expect(editorBox(page).locator("strong")).toHaveText("bolded");
});
