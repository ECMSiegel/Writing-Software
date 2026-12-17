import { test, expect, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// SC-12: enter the next or previous section only from the edge of this one.
const editor = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
type MountedEditor = {
  commands: { setTextSelection(pos: number): boolean };
  state: { doc: { content: { size: number } }; selection: { from: number; to: number; empty: boolean } };
  view: { focus(): void };
};

async function place(page: Page, n: number, end: boolean) {
  await editor(page, n).evaluate((el, end) => {
    const e = (el as unknown as { editor: MountedEditor }).editor;
    e.view.focus();
    e.commands.setTextSelection(end ? e.state.doc.content.size - 1 : 1);
  }, end);
}

async function selection(page: Page, n: number) {
  return editor(page, n).evaluate((el) => {
    const e = (el as unknown as { editor: MountedEditor }).editor;
    const { from, to, empty } = e.state.selection;
    return { from, to, empty, end: e.state.doc.content.size - 1, focused: document.activeElement === el };
  });
}

async function atEdge(page: Page, n: number, end: boolean) {
  await expect(editor(page, n)).toBeFocused();
  const s = await selection(page, n);
  expect(s.empty).toBe(true);
  expect(s.from).toBe(end ? s.end : 1);
}

async function open(page: Page, continuous: boolean, count = 3) {
  await page.setViewportSize({ width: 2560, height: 1415 });
  const ids = await seedSections(page, { count, scroll: true });
  if (continuous) {
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      p.pageLayout = { ...p.pageLayout, mode: "continuous", zoom: 100 };
      localStorage.setItem(key, JSON.stringify(p));
    });
    await page.reload();
  }
  await expect(page.locator(".section-scroll")).toHaveCount(1, { timeout: 60_000 });
  await expect(editor(page, 1)).toBeVisible();
  return ids;
}

for (const continuous of [false, true]) {
  test.describe(continuous ? "continuous view" : "Page view", () => {
    test("arrows cross and return, leaving both sections unchanged", async ({ page }) => {
      test.setTimeout(120_000);
      await open(page, continuous);
      await place(page, 1, true);
      await page.keyboard.press("ArrowDown");
      await atEdge(page, 2, false);
      await page.keyboard.press("ArrowUp");
      await atEdge(page, 1, true);
      await page.keyboard.press("ArrowRight");
      await atEdge(page, 2, false);
      await page.keyboard.press("ArrowLeft");
      await atEdge(page, 1, true);
      await expect(editor(page, 1)).toHaveText("Section 1 body text.");
      await expect(editor(page, 2)).toHaveText("Section 2 body text.");
    });

    test("selection and deletion stop at the section edge; select all and Tab stay local", async ({ page }) => {
      test.setTimeout(120_000);
      await open(page, continuous);
      await place(page, 1, true);
      const beforeShift = await selection(page, 1);
      await page.keyboard.press("Shift+ArrowDown");
      expect(await selection(page, 1)).toEqual(beforeShift);
      await place(page, 1, true);
      await page.keyboard.press("Delete");
      await atEdge(page, 1, true);
      await place(page, 2, false);
      await page.keyboard.press("Backspace");
      await atEdge(page, 2, false);
      await page.keyboard.press("ControlOrMeta+a");
      const s = await selection(page, 2);
      expect(s.focused && !s.empty && s.from >= 0 && s.from <= 1 && s.to >= s.end && s.to <= s.end + 1).toBe(true);
      await place(page, 2, true);
      await page.keyboard.press("Tab");
      await expect(editor(page, 3)).not.toBeFocused();
      await expect(editor(page, 1)).toHaveText("Section 1 body text.");
      await expect(editor(page, 2)).toHaveText("Section 2 body text.");
      await expect(editor(page, 3)).toHaveText("Section 3 body text.");
    });
  });
}

test("ArrowDown mounts the next section after it has left the live set", async ({ page }) => {
  test.setTimeout(180_000);
  const ids = await open(page, true, 40);
  await place(page, 1, true);
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const nextSlot = page.locator(`.section-slot[data-entry="${ids[1]}"]`);
  await expect(nextSlot.locator(".section-placeholder")).toHaveCount(1, { timeout: 30_000 });
  await page.keyboard.press("ArrowDown");
  await atEdge(page, 2, false);
  await expect(editor(page, 2)).toHaveText("Section 2 body text.");
});

// The caret set on the page and the key in one task, so the editor has not read the caret yet: a click and a quick
// arrow, or a busy Mac. Its old caret (the section's start or end) must not carry the writer into another section.
test("an arrow pressed before the editor has read a new caret stays in the section", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, false);
  for (const [key, end] of [["ArrowLeft", false], ["ArrowUp", false], ["ArrowRight", true], ["ArrowDown", true]] as const) {
    await place(page, 2, end);
    await atEdge(page, 2, end);
    const left = await editor(page, 2).evaluate((el, key) => {
      const e = (el as unknown as { editor: MountedEditor }).editor;
      const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
      const old = e.state.selection.from;
      window.getSelection()!.collapse(text, 8);
      const stale = e.state.selection.from === old;
      const event = new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      return { stale, taken: event.defaultPrevented, focused: document.activeElement === el };
    }, key);
    expect(left, key).toEqual({ stale: true, taken: false, focused: true });
    await expect.poll(async () => (await selection(page, 2)).from, { message: key }).toBe(9);
  }
});

test("a horizontal arrow follows a paragraph drawn right to left", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 3, scroll: true, blocks: (i) => [
    { type: "paragraph", content: [{ type: "text", text: `שלום עולם ${i + 1}` }] },
  ] });
  await place(page, 1, true);
  // FX-16 supplies paragraph direction. Simulate its drawn RTL in this copy.
  await page.addStyleTag({ content: ".section-slot .ProseMirror p { direction: rtl }" });
  await page.keyboard.press("ArrowLeft");
  await atEdge(page, 2, false);
  await page.keyboard.press("ArrowRight");
  await atEdge(page, 1, true);
});

test("the gap cursor above the first table is offered before leaving the section", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 3, scroll: true, blocks: (i) => i === 1 ? [
    { type: "table", content: [{ type: "tableRow", content: [
      { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Cell" }] }] },
    ] }] },
    { type: "paragraph", content: [{ type: "text", text: "After table" }] },
  ] : [{ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} body text.` }] }] });
  await editor(page, 2).evaluate((el) => {
    const e = (el as unknown as { editor: MountedEditor }).editor;
    e.view.focus();
    e.commands.setTextSelection(4); // start of the first cell's paragraph
  });
  await page.keyboard.press("ArrowUp");
  await expect(editor(page, 2)).toBeFocused();
  expect((await selection(page, 2)).from).toBe(0);
  await page.keyboard.press("ArrowUp");
  await atEdge(page, 1, true);
});

test("returning to the end of a tall section keeps the caret visible", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 3, scroll: true, blocks: (i) => {
    const words = Array.from({ length: 900 }, (_, k) => `word${k}`).join(" ");
    return [{ type: "paragraph", content: [{ type: "text", text: i === 0 ? words : `Section ${i + 1} body text.` }] }];
  } });
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-main').filter({ hasText: /^Section 2$/ }).click();
  await place(page, 2, false);
  await page.keyboard.press("ArrowUp");
  await atEdge(page, 1, true);
  const visible = await editor(page, 1).evaluate((el) => {
    const e = (el as unknown as { editor: { state: { selection: { head: number } }; view: { coordsAtPos(pos: number): { top: number; bottom: number } } } }).editor;
    const caret = e.view.coordsAtPos(e.state.selection.head);
    const scroll = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    return { above: caret.top - scroll.top, below: scroll.bottom - caret.bottom };
  });
  expect(visible.above).toBeGreaterThanOrEqual(-2);
  expect(visible.below).toBeGreaterThanOrEqual(-2);
});

test("a page gap in the last paragraph stays inside the section until its true end", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 3, scroll: true, blocks: (i) => [
    { type: "paragraph", content: [{ type: "text", text: i === 0
      ? Array.from({ length: 900 }, (_, k) => `word${k}`).join(" ")
      : `Section ${i + 1} body text.` }] },
  ] });
  const boundary = await editor(page, 1).evaluate((el) => {
    const e = (el as unknown as { editor: MountedEditor & { view: {
      posAtDOM(node: Node, offset: number): number;
    } } }).editor;
    const spacer = el.querySelector<HTMLElement>(".page-spacer[data-inline]")!;
    const parent = spacer.parentNode!;
    const pos = e.view.posAtDOM(parent, [...parent.childNodes].indexOf(spacer));
    e.view.focus();
    e.commands.setTextSelection(pos - 2);
    return pos;
  });
  await page.keyboard.press("ArrowDown");
  await expect(editor(page, 1)).toBeFocused();
  await expect.poll(async () => (await selection(page, 1)).from).toBeGreaterThanOrEqual(boundary);
  await place(page, 1, true);
  await page.keyboard.press("ArrowDown");
  await atEdge(page, 2, false);
});

// T1060 repair. Ruling 1: Backspace at a section's start does what the editor does there off the mode.
const opening: Record<number, unknown[]> = {
  1: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Item" }] }] }] }],
  2: [{ type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Quoted" }] }] }],
  3: [{ type: "heading", attrs: { level: 2 } }],
};
// Sections 2 to 4 open with a list, a quote and an empty heading; Sections 5 to 7 open the same way.
const openingBlocks = (i: number) => [
  ...(opening[i > 3 ? i - 3 : i] ?? []),
  { type: "paragraph", content: [{ type: "text", text: "Body text." }] },
];

async function backspaceAtStart(page: Page, box: ReturnType<typeof editor>) {
  await box.evaluate((el) => {
    type S = { constructor: { atStart(doc: unknown): S } };
    const e = (el as unknown as { editor: { state: { doc: unknown; selection: S; tr: { setSelection(s: S): unknown } };
      view: { focus(): void; dispatch(tr: unknown): void } } }).editor;
    e.view.focus();
    e.view.dispatch(e.state.tr.setSelection(e.state.selection.constructor.atStart(e.state.doc)));
  });
  await expect(box).toBeFocused();
  await page.keyboard.press("Backspace");
  return box.evaluate((el) => (el as unknown as { editor: { getHTML(): string } }).editor.getHTML());
}

test("Backspace at the start of a list, a quote or an empty heading opening a section does what it does off the mode", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  const row = (n: number) => page.locator('.sidebar-group[data-group="manuscript"] .entry-main').filter({ hasText: new RegExp(`^Section ${n}$`) });
  // Off the mode (one section at a time): Sections 2 to 4.
  await seedSections(page, { count: 7, blocks: openingBlocks });
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  const single = page.getByRole("textbox", { name: "Writing editor", exact: true });
  const off: Record<number, string> = {};
  for (const n of [2, 3, 4]) {
    await row(n).click();
    await expect(page.locator(".breadcrumb-title")).toHaveText(`Section ${n}`);
    off[n] = await backspaceAtStart(page, single);
  }
  console.log(`SC-12 Backspace off the mode: ${JSON.stringify(off)}`);
  expect(off[2].startsWith("<p>Item</p>"), "the item lifts").toBe(true);
  // In the mode: the same press at the start of Sections 5 to 7.
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.settings = { ...(p.settings ?? {}), "writing.scrollThroughSections": true };
    localStorage.setItem(key, JSON.stringify(p));
  });
  await page.reload();
  await expect(page.locator(".section-scroll")).toHaveCount(1, { timeout: 60_000 });
  const on: Record<number, string> = {};
  for (const n of [5, 6, 7]) {
    await expect(editor(page, n)).toBeVisible();
    on[n - 3] = await backspaceAtStart(page, editor(page, n));
  }
  console.log(`SC-12 Backspace in the mode: ${JSON.stringify(on)}`);
  expect(on).toEqual(off);
  await expect(editor(page, 1)).toHaveText("Body text.");
});

// Ruling 2: crossing by arrow behaves like one manuscript.
const lines = (i: number) => Array.from({ length: 6 }, (_, k) => ({
  type: "paragraph", content: [{ type: "text", text: k === 5 ? `Section ${i + 1} last line.` : `Section ${i + 1} line ${k + 1}.` }],
}));

/** The caret of Section n against the pane's scroller, in drawn pixels, and that editor's own scroll margin. */
async function caretView(page: Page, n: number, at: "caret" | "start" | "end" = "caret") {
  return editor(page, n).evaluate((el, at) => {
    type V = { state: { selection: { head: number }; doc: { content: { size: number } } }; coordsAtPos(pos: number, side?: number): { top: number; bottom: number };
      someProp(name: string): unknown };
    const view = (el as unknown as { editor: { view: V } }).editor.view;
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    document.body.appendChild(probe);
    const unzoomed = probe.getBoundingClientRect().width > 75;
    probe.remove();
    let zoom = 1;
    for (let n: Element | null = el; n; n = n.parentElement) zoom *= parseFloat(getComputedStyle(n).zoom) || 1;
    const k = unzoomed ? zoom : 1;
    const pos = at === "start" ? 1 : at === "end" ? view.state.doc.content.size - 1 : view.state.selection.head;
    const c = view.coordsAtPos(pos, 1);
    const sc = document.querySelector<HTMLElement>(".writer-scroll")!;
    const b = sc.getBoundingClientRect();
    const side = (v: unknown, name: "top" | "bottom", fallback: number) =>
      typeof v === "number" ? v : v && typeof v === "object" ? ((v as Record<string, number>)[name] ?? fallback) : fallback;
    const margin = view.someProp("scrollMargin");
    const threshold = view.someProp("scrollThreshold");
    return {
      above: c.top * k - b.top, below: b.bottom - c.bottom * k, st: sc.scrollTop, height: sc.clientHeight,
      marginTop: side(margin, "top", 5), marginBottom: side(margin, "bottom", 5), thresholdTop: side(threshold, "top", 0),
    };
  }, at);
}

/** Scrolls the pane (as a reader would) so that a line of Section n (its start or end) sits `at` px below the view's top. */
async function scrollLineTo(page: Page, n: number, line: "start" | "end", at: number) {
  const v = await caretView(page, n, line);
  await page.locator(".writer-scroll").evaluate((el, d) => { el.scrollTop += d; }, v.above - at);
  await page.waitForTimeout(450); // past SC-23b's 200 ms and SC-11b's 400 ms of the reader's own input
}

const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100)))));
const title = (page: Page) => page.locator(".breadcrumb-title");

for (const continuous of [false, true]) {
  test.describe(continuous ? "continuous view, one manuscript" : "Page view, one manuscript", () => {
    test("an edge on screen: every arrow crosses and returns without moving the view or naming a section as a jump", async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width: 2560, height: 1415 });
      await seedSections(page, { count: 12, scroll: true, blocks: lines });
      if (continuous) {
        await page.evaluate(() => {
          const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
          const p = JSON.parse(localStorage.getItem(key)!);
          p.pageLayout = { ...p.pageLayout, mode: "continuous", zoom: 100 };
          localStorage.setItem(key, JSON.stringify(p));
        });
        await page.reload();
      }
      await expect(editor(page, 2)).toBeVisible({ timeout: 60_000 });
      // The edge in the middle of the view: Section 1's last line and Section 2's first line both on screen.
      const last = await caretView(page, 1, "end");
      const gap = (await caretView(page, 2, "start")).above - last.above;
      expect(gap, "the edge fits in the view").toBeLessThan(last.height - 200);
      await scrollLineTo(page, 1, "end", (last.height - gap) / 2);
      await place(page, 1, true);
      const start = await caretView(page, 1);
      const named = await title(page).textContent();
      for (const [key, n, end] of [["ArrowDown", 2, false], ["ArrowUp", 1, true], ["ArrowRight", 2, false], ["ArrowLeft", 1, true]] as const) {
        await page.keyboard.press(key);
        await atEdge(page, n, end);
        await frames(page);
        const v = await caretView(page, n);
        expect(Math.abs(v.st - start.st), `${key}: the view did not move`).toBeLessThanOrEqual(1);
        expect(v.above).toBeGreaterThan(0);
        expect(v.below).toBeGreaterThan(0);
        await expect(title(page), `${key}: the title still follows the top third`).toHaveText(named!);
      }
      await expect(editor(page, 1)).toContainText("Section 1 last line.");
      await expect(editor(page, 2)).toContainText("Section 2 last line.");
    });
  });
}

// The margin is the editor's own: the sticky ruler's when it is shown. A short window and a zoom other than 100 too.
for (const [name, mode, zoom, ruler, size] of [
  ["Page view with the ruler", "pages", 100, true, { width: 2560, height: 1415 }],
  ["continuous view", "continuous", 100, false, { width: 2560, height: 1415 }],
  ["Page view in a short window", "pages", 100, true, { width: 1240, height: 840 }],
  ["Page view at 75%", "pages", 75, false, { width: 2560, height: 1415 }],
] as const) {
  test(`${name}: a landing line out of view: the view moves only as far as the caret needs, with the editor's margin`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(size);
    await seedSections(page, { count: 24, scroll: true, blocks: lines });
    await page.evaluate((c) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      p.pageLayout = { ...p.pageLayout, mode: c.mode, zoom: c.zoom };
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("folio.workspace.ruler", String(c.ruler));
    }, { mode, zoom, ruler });
    await page.reload();
    await expect(editor(page, 1)).toBeVisible({ timeout: 60_000 });
    // Down: Section 9's last line just above the view's bottom, Section 10's first line below it.
    await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight * 0.35; });
    await expect(editor(page, 10)).toBeVisible({ timeout: 30_000 });
    const height = (await caretView(page, 9, "end")).height;
    await scrollLineTo(page, 9, "end", height - 60);
    expect(Math.abs((await caretView(page, 9, "end")).above - (height - 60)), "set up").toBeLessThanOrEqual(2);
    await place(page, 9, true);
    const down = await caretView(page, 9);
    await page.keyboard.press("ArrowDown");
    await atEdge(page, 10, false);
    await frames(page);
    const landed = await caretView(page, 10);
    console.log(`SC-12 ${name}: margin top ${landed.marginTop}, threshold top ${landed.thresholdTop}, bottom ${landed.marginBottom}; moved ${landed.st - down.st} px`);
    expect(landed.st).toBeGreaterThan(down.st);
    expect(Math.abs(landed.below - landed.marginBottom), "the caret's line at the bottom, less the margin").toBeLessThanOrEqual(2);
    // Up: Section 10's first line just below the view's top (under the ruler when it is shown), Section 9's end above.
    const top = (await caretView(page, 10)).thresholdTop;
    await scrollLineTo(page, 10, "start", top + 30);
    expect(Math.abs((await caretView(page, 10, "start")).above - (top + 30)), "set up").toBeLessThanOrEqual(2);
    await place(page, 10, false);
    const up = await caretView(page, 10);
    await page.keyboard.press("ArrowUp");
    await atEdge(page, 9, true);
    await frames(page);
    const back = await caretView(page, 9);
    expect(back.st).toBeLessThan(up.st);
    expect(Math.abs(back.above - back.marginTop), "the caret's line at the top, less the margin").toBeLessThanOrEqual(2);
    // The view stays where the caret put it, and a wheel moves the text by the wheel only.
    await page.waitForTimeout(400);
    expect((await caretView(page, 9)).st).toBe(back.st);
    const box = await page.locator(".writer-scroll").boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(400);
    expect(Math.abs((await caretView(page, 9)).above - (back.above - 300))).toBeLessThanOrEqual(2);
  });
}

test("ArrowUp into the end of a tall section far out of view, while the view still moves: the caret ends in view", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 30, scroll: true, blocks: (i) => i === 0
    ? [{ type: "paragraph", content: [{ type: "text", text: Array.from({ length: 2400 }, (_, k) => `word${k}`).join(" ") }] }]
    : lines(i) });
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-main').filter({ hasText: /^Section 2$/ }).click();
  await place(page, 2, false);
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
  await page.waitForTimeout(700);
  // Momentum, played in the page: a decaying wheel stream and the scroll it makes, every 16 ms.
  await page.evaluate(() => {
    const w = window as unknown as { __done: boolean };
    w.__done = false;
    const sc = document.querySelector<HTMLElement>(".writer-scroll")!;
    let size = 40;
    let n = 0;
    const step = () => {
      if (n++ >= 60) { w.__done = true; return; }
      sc.dispatchEvent(new WheelEvent("wheel", { deltaY: size, bubbles: true, cancelable: true }));
      sc.scrollTop += size;
      size *= 0.97;
      window.setTimeout(step, 16);
    };
    step();
  });
  await page.waitForTimeout(80);
  await page.keyboard.press("ArrowUp");
  await atEdge(page, 1, true);
  await page.waitForFunction(() => (window as unknown as { __done: boolean }).__done);
  await page.waitForTimeout(500);
  const v = await caretView(page, 1);
  expect(v.above, "the caret below the view's top").toBeGreaterThanOrEqual(-2);
  expect(v.below, "the caret above the view's bottom").toBeGreaterThanOrEqual(-2);
});

test("a far crossing is the writer moving the caret: the title follows the top third, not the section as a jump", async ({ page }) => {
  test.setTimeout(180_000);
  const ids = await open(page, true, 40);
  await place(page, 1, true);
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(700);
  await page.keyboard.press("ArrowDown");
  await atEdge(page, 2, false);
  const scroller = page.locator(".writer-scroll");
  // Section 2 (one line) brought into view; the top-third line then lies in a later section.
  await expect.poll(() => scroller.evaluate((el, id) => {
    const two = el.querySelector<HTMLElement>(`.section-slot[data-entry="${id}"]`)!.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return two.top >= b.top - 2 && two.bottom <= b.bottom + 2;
  }, ids[1])).toBe(true);
  await page.waitForTimeout(500);
  const rule = await scroller.evaluate((el) => {
    const slots = Array.from(el.querySelectorAll<HTMLElement>(".section-scroll > .section-slot"));
    const base = el.getBoundingClientRect().top;
    let index = 0;
    slots.forEach((s, k) => { if (s.getBoundingClientRect().top - base <= el.clientHeight / 3) index = k; });
    return `Section ${index + 1}`;
  });
  expect(rule).not.toBe("Section 2");
  await expect(title(page)).toHaveText(rule);
});

// T1060, second repair: the crossing is complete before the key's handler returns, so the next key always meets the
// neighbour. A busy Mac is played by holding the page's animation frames (every requestAnimationFrame waits until
// `releaseFrames`): anything that waits for a frame has not happened when the next key arrives.
async function holdFrames(page: Page) {
  await page.evaluate(() => {
    type W = { __held?: Map<number, FrameRequestCallback>; __raf?: typeof requestAnimationFrame; __caf?: typeof cancelAnimationFrame };
    const w = window as unknown as W & Window;
    if (w.__held) return;
    const held = (w.__held = new Map());
    w.__raf = window.requestAnimationFrame.bind(window);
    w.__caf = window.cancelAnimationFrame.bind(window);
    let n = 1e9;
    window.requestAnimationFrame = (cb) => { held.set(++n, cb); return n; };
    window.cancelAnimationFrame = (k) => { if (!held.delete(k)) w.__caf!(k); };
  });
}
async function releaseFrames(page: Page) {
  await page.evaluate(() => {
    type W = { __held?: Map<number, FrameRequestCallback>; __raf?: typeof requestAnimationFrame; __caf?: typeof cancelAnimationFrame };
    const w = window as unknown as W & Window;
    const held = w.__held;
    if (!held) return;
    window.requestAnimationFrame = w.__raf!;
    window.cancelAnimationFrame = w.__caf!;
    delete w.__held;
    for (const cb of held.values()) window.requestAnimationFrame(cb);
  });
}
/** Runs the frame callbacks held so far, once (those they ask for wait for the next step). */
const stepFrame = (page: Page) => page.evaluate(() => {
  const held = (window as unknown as { __held?: Map<number, FrameRequestCallback> }).__held!;
  const due = [...held.values()];
  held.clear();
  const at = performance.now();
  for (const cb of due) cb(at);
});
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 150)))));

async function openLayout(page: Page, continuous: boolean, count: number, size = { width: 2560, height: 1415 }) {
  await page.setViewportSize(size);
  const ids = await seedSections(page, { count, scroll: true });
  await page.evaluate((mode) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.pageLayout = { ...p.pageLayout, mode, zoom: 100 };
    localStorage.setItem(key, JSON.stringify(p));
  }, continuous ? "continuous" : "pages");
  await page.reload();
  await expect(page.locator(".section-scroll")).toHaveCount(1, { timeout: 60_000 });
  await expect(editor(page, 1)).toBeVisible();
  return ids;
}

for (const continuous of [false, true]) {
  for (const down of [true, false]) {
    test(`${continuous ? "continuous view" : "Page view"}: ${down ? "ArrowDown" : "ArrowUp"} then a letter with no wait, from a caret off screen into a section that is not live: the letter lands in the neighbour`, async ({ page }) => {
      test.setTimeout(240_000);
      const warnings: string[] = [];
      page.on("console", (m) => { if (/flushSync/.test(m.text())) warnings.push(m.text()); });
      const ids = await openLayout(page, continuous, 40);
      // Where the focus is when the arrow's keydown has finished its way through the page (the window hears it last).
      await page.evaluate(() => {
        const w = window as unknown as { __afterArrow: string[] };
        w.__afterArrow = [];
        window.addEventListener("keydown", (e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") w.__afterArrow.push(document.activeElement?.getAttribute("aria-label") ?? "");
        });
      });
      const sc = page.locator(".writer-scroll");
      // Four crossings: frames held for the first two (a busy Mac), none for the last two.
      for (const [k, from] of (down ? [1, 5, 9, 13] : [4, 8, 12, 16]).entries()) {
        const to = down ? from + 1 : from - 1;
        await sc.evaluate((el, id) => {
          const s = el.querySelector<HTMLElement>(`.section-slot[data-entry="${id}"]`)!;
          el.scrollTop += s.getBoundingClientRect().top - el.getBoundingClientRect().top;
        }, ids[from - 1]);
        await expect(editor(page, from)).toBeVisible({ timeout: 30_000 });
        await place(page, from, down);
        await atEdge(page, from, down);
        await sc.evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await expect(page.locator(`.section-slot[data-entry="${ids[to - 1]}"] .section-placeholder`)).toHaveCount(1, { timeout: 30_000 });
        await page.waitForTimeout(450);
        if (k < 2) await holdFrames(page);
        await page.keyboard.press(down ? "ArrowDown" : "ArrowUp");
        await page.keyboard.press("K");
        await releaseFrames(page);
        await settle(page);
        await expect(editor(page, to), `try ${k + 1}: the letter in Section ${to}`)
          .toHaveText(down ? `KSection ${to} body text.` : `Section ${to} body text.K`);
        await expect(editor(page, from), `try ${k + 1}: Section ${from} unchanged`).toHaveText(`Section ${from} body text.`);
        await expect(editor(page, to)).toBeFocused();
      }
      // Each crossing was complete before its key's handling ended: the neighbour's editor already had the focus.
      expect(await page.evaluate(() => (window as unknown as { __afterArrow: string[] }).__afterArrow))
        .toEqual((down ? [2, 6, 10, 14] : [3, 7, 11, 15]).map((n) => `Writing editor, Section ${n}`));
      expect(warnings, "React never refused a flushSync").toEqual([]);
    });
  }

  test(`${continuous ? "continuous view" : "Page view"}: twelve fast ArrowDowns across one-line sections move twelve sections, with frames running and held`, async ({ page }) => {
    test.setTimeout(240_000);
    await openLayout(page, continuous, 30, { width: 1240, height: 840 });
    await place(page, 1, true);
    for (let k = 0; k < 12; k++) await page.keyboard.press("ArrowDown");
    await atEdge(page, 13, false);
    await place(page, 13, true);
    await holdFrames(page);
    for (let k = 0; k < 12; k++) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("K");
    await releaseFrames(page);
    await settle(page);
    await expect(editor(page, 25)).toHaveText("KSection 25 body text.");
    await expect(editor(page, 25)).toBeFocused();
  });

  // SC-10: a remount (here Cmd+Z of a Replace in project) restores the view's anchor in the first frame after the new
  // scroller registers, and gives the caret back in a later frame (the restore has run by then: this case is the
  // first moment a key can reach the editor). The frames are stepped one at a time and the arrow pressed in the first
  // one where the caret's editor has the focus again: the crossing must end with the caret in view.
  test(`${continuous ? "continuous view" : "Page view"}: an arrow crossing in the first frame the caret is back after a remount ends with the caret in view`, async ({ page }) => {
    test.setTimeout(240_000);
    const ids = await openLayout(page, continuous, 40);
    await page.getByRole("textbox", { name: "Search project" }).fill("Section 30 body");
    await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
    await page.getByRole("dialog").getByLabel("Replace with").fill("Thirtieth part");
    await page.getByRole("dialog").getByRole("button", { name: "Replace all" }).click();
    await expect(page.locator(".notice")).toContainText("Replaced 1");
    await page.getByRole("textbox", { name: "Search project" }).fill("");
    const sc = page.locator(".writer-scroll");
    await sc.evaluate((el, id) => {
      const s = el.querySelector<HTMLElement>(`.section-slot[data-entry="${id}"]`)!;
      el.scrollTop += s.getBoundingClientRect().top - el.getBoundingClientRect().top;
    }, ids[19]);
    await expect(editor(page, 20)).toBeVisible({ timeout: 30_000 });
    // Section 20's last line just above the view's bottom.
    const height = (await caretView(page, 20, "end")).height;
    await scrollLineTo(page, 20, "end", height - 60);
    await place(page, 20, true);
    await atEdge(page, 20, true);
    const probe = () => page.evaluate(() => {
      const el = document.querySelector<HTMLElement>(".writer-scroll")!;
      const w = window as unknown as { __scroller?: HTMLElement };
      const same = w.__scroller === el;
      w.__scroller = el;
      return { st: Math.round(el.scrollTop), same };
    });
    const before = await probe();
    await holdFrames(page);
    await page.keyboard.press("ControlOrMeta+z");
    const focusedAt = { frame: -1, st: -1 };
    for (let f = 0; f < 12 && focusedAt.frame < 0; f++) {
      const st = await page.evaluate((name) => {
        const el = document.querySelector<HTMLElement>(".writer-scroll")!;
        return document.activeElement?.getAttribute("aria-label") === name ? Math.round(el.scrollTop) : -1;
      }, "Writing editor, Section 20");
      if (st >= 0) Object.assign(focusedAt, { frame: f, st });
      else await stepFrame(page);
    }
    expect(focusedAt.frame, "the caret's editor has the focus again within 12 frames").toBeGreaterThanOrEqual(0);
    await atEdge(page, 20, true);
    const remounted = await probe();
    await page.keyboard.press("ArrowDown");
    const crossed = await probe();
    console.log(`SC-12 remount: the caret's editor focused again after ${focusedAt.frame} frames, scrollTop then ${focusedAt.st}`);
    await releaseFrames(page);
    await settle(page);
    await page.waitForTimeout(300);
    const after = await probe();
    console.log(`SC-12 remount: before ${JSON.stringify(before)}, after Cmd+Z ${JSON.stringify(remounted)}, after the arrow ${JSON.stringify(crossed)}, after the frames ${JSON.stringify(after)}`);
    expect(remounted.same, "Cmd+Z made a new scroller (a remount)").toBe(false);
    await atEdge(page, 21, false);
    const v = await caretView(page, 21);
    expect(v.above, "the caret below the view's top").toBeGreaterThanOrEqual(-2);
    expect(v.below, "the caret above the view's bottom").toBeGreaterThanOrEqual(-2);
  });
}
