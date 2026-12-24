import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { seedSections } from "./helpers/sectionScroll";
import { showTuckedSidebar } from "./helpers/settings";
import { setZoom } from "./pages-helpers";

// The line being read stays at the same height in "Scroll through sections" too (card A2), where the section window also
// writes the scroll. Every painted frame from the change to rest is recorded and none may be more than a line off.
// "The line" is the caret's when it is on screen, else the line at the top of the view. Positions are read from the
// drawn text itself (a DOM range over one character), never through the app's own measuring.

const WORDS = "alpha beta gamma delta evidence measure margin".split(" ");
const words = (n: number) => Array.from({ length: n }, (_, i) => WORDS[(i * 3 + n) % WORDS.length]).join(" ");
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
/** Sections 40 (the caret's) and 43 (read with the caret elsewhere) are long, the rest about a screen each. */
const blocks = (i: number) => Array.from({ length: i === 39 || i === 42 ? 30 : 4 },
  (_, p) => para(`Paragraph ${i + 1}.${p + 1} ${words(30 + ((i + p) % 5) * 9)}.`));

const SECTIONS = 60;
const slotEditor = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const row = (page: Page, n: number) => page.locator('.sidebar .entry-main').filter({ hasText: new RegExp(`^Section ${n}$`) });

async function frames(page: Page, n = 2) {
  await page.evaluate((count) => new Promise<void>((resolve) => {
    let left = count;
    const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  }), n);
}

/** Layout, pagination, the window's fill and any hold have finished: nothing has moved for 20 frames. */
async function settle(page: Page) {
  await frames(page, 3);
  await page.evaluate(() => new Promise<void>((resolve) => {
    let last = "";
    let still = 0;
    let frames = 0;
    const step = () => {
      const sc = document.querySelector<HTMLElement>(".writer-scroll")!;
      const papers = [...sc.querySelectorAll(".editor-paper")].map((p) => Math.round(p.getBoundingClientRect().height)).join();
      const now = `${sc.scrollTop} ${sc.scrollHeight} ${sc.clientWidth} ${papers}`;
      still = now === last ? still + 1 : 0;
      last = now;
      if (still >= 20 || ++frames > 600) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }));
}

type Line = { mid: number; height: number; viewTop: number };

/**
 * Records in the page where the line at `pos` of section `n` stands in every frame as it is painted (null: the section is
 * not drawn). The sample is taken in the ResizeObserver step, after the app's own observers and before the paint: a
 * message posted from a frame can arrive a whole frame late in WebKit and read a layout that is never painted.
 */
async function record(page: Page, n: number, pos: number) {
  await page.evaluate(([label, at]: [string, number]) => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    document.body.appendChild(probe);
    const unzoomed = probe.getBoundingClientRect().width > 75; // WebKit can report a zoomed element's own space
    probe.remove();
    const read = (): Line | null => {
      const el = document.querySelector<any>(`[aria-label="${label}"]`);
      const sc = el?.closest(".writer-scroll") as HTMLElement | null;
      if (!el?.editor || !sc) return null;
      const view = el.editor.view;
      const a = view.domAtPos(at, 1);
      const b = view.domAtPos(at + 1, -1);
      const range = document.createRange();
      range.setStart(a.node, a.offset);
      range.setEnd(b.node, b.offset);
      const r = range.getClientRects()[0];
      if (!r) return null;
      let k = 1;
      if (unzoomed) for (let z = el as Element | null; z; z = z.parentElement) k *= parseFloat(getComputedStyle(z).zoom) || 1;
      const strip = sc.querySelector(".ruler-strip")?.getBoundingClientRect();
      return { mid: ((r.top + r.bottom) / 2) * k, height: (r.bottom - r.top) * k, viewTop: Math.max(sc.getBoundingClientRect().top, strip?.height ? strip.bottom * k : 0) };
    };
    // Ever deeper: while observers are being told, a new observation is told in the same frame only if it is deeper.
    const root = document.body.appendChild(document.createElement("div"));
    root.style.cssText = "position:fixed;left:0;top:0;visibility:hidden";
    const deep: HTMLElement[] = [];
    for (let i = 1, el = root; i <= 90; i++) {
      el = el.appendChild(document.createElement("div"));
      el.style.cssText = "width:1px;height:1px";
      if (i % 30 === 0) deep.push(el);
    }
    const painted: (Line | null)[] = [];
    let on = true;
    let sample: Line | null | undefined;
    // Made anew in each frame, so told after whatever the app made; the last one told reads what is painted.
    const observe = (level: number) => {
      const observer = new ResizeObserver(() => {
        observer.disconnect();
        sample = read();
        if (level + 1 < deep.length) observe(level + 1);
      });
      observer.observe(deep[level]);
    };
    const frame = () => {
      if (sample !== undefined) painted.push(sample);
      sample = undefined;
      if (!on) return root.remove();
      observe(0);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    (window as any).__painted = { painted, read, stop: () => { on = false; } };
  }, [`Writing editor, Section ${n}`, pos] as [string, number]);
}
const painted = (page: Page) => page.evaluate(() => new Promise<(Line | null)[]>((resolve) => {
  const rec = (window as any).__painted;
  rec.stop();
  requestAnimationFrame(() => requestAnimationFrame(() => resolve(rec.painted)));
}));

/** Where the line is now, as `record` reads it. */
async function lineAt(page: Page, n: number, pos: number): Promise<Line> {
  await record(page, n, pos);
  const line = await page.evaluate(() => (window as any).__painted.read() as Line | null);
  await painted(page);
  expect(line, "the line is drawn").not.toBeNull();
  return line!;
}

/** Runs `change` and checks every frame painted while it happens and until the page is at rest. Where the change puts
 *  something over the line's height (a new pane header), the line is expected just below it. */
async function holds(page: Page, n: number, pos: number, label: string, change: () => Promise<unknown>) {
  const before = await lineAt(page, n, pos);
  await record(page, n, pos);
  await frames(page, 2);
  await change();
  await settle(page);
  const list = await painted(page);
  expect(list.length, "frames were recorded").toBeGreaterThan(10);
  const off = list.map((now) => {
    if (!now) return Infinity;
    const wanted = Math.max(before.mid, now.viewTop + now.height / 2);
    return Math.abs(now.mid - wanted) - Math.max(before.height, now.height);
  });
  const bad = off.filter((over) => over > 0).length;
  const worst = Math.max(0, ...off) === Infinity ? "not drawn" : `${Math.round(Math.max(0, ...off))} px beyond a line`;
  const last = list[list.length - 1];
  test.info().annotations.push({ type: label, description: `${list.length} frames, ${bad} off, worst ${worst}, at rest ${last ? Math.round(last.mid - before.mid) : "?"} px` });
  expect.soft(bad, `${label}: ${bad} of ${list.length} painted frames off, worst ${worst}, at rest ${last ? Math.round(last.mid - before.mid) : "?"} px`).toBe(0);
}

/** The position `into` characters into the textblock of section `n` that starts with `start`. */
const posIn = (page: Page, n: number, start: string, into = 3) => slotEditor(page, n).evaluate((el: any, [text, by]: [string, number]) => {
  let found = -1;
  el.editor.state.doc.descendants((node: any, pos: number) => {
    if (found < 0 && node.isTextblock && node.textContent.startsWith(text)) found = pos + 1 + by;
    return found < 0;
  });
  return found;
}, [start, into] as [string, number]);

/** Puts the caret at `pos` of section `n` and focuses it, without scrolling. */
const caretAt = (page: Page, n: number, pos: number) => slotEditor(page, n).evaluate((el: any, at: number) => {
  el.editor.commands.setTextSelection(at);
  el.editor.view.dom.focus({ preventScroll: true });
}, pos);

const viewBox = (page: Page) => page.locator(".writer-scroll").first().evaluate((sc: HTMLElement) => {
  const box = sc.getBoundingClientRect();
  const strip = sc.querySelector(".ruler-strip")?.getBoundingClientRect();
  return { top: Math.max(box.top, strip?.height ? strip.bottom : -Infinity), bottom: box.bottom };
});

/** Scrolls so that the line at `pos` of section `n` sits `share` of the way down the view. */
async function scrollLineTo(page: Page, n: number, pos: number, share: number) {
  for (let i = 0; i < 3; i++) {
    const [{ top, bottom }, line] = [await viewBox(page), await lineAt(page, n, pos)];
    await page.locator(".writer-scroll").first().evaluate((sc, by) => { sc.scrollTop += by; }, line.mid - (top + (bottom - top) * share));
    await frames(page, 3);
  }
  await settle(page);
}

/** The position of the first character of the highest line of section `n` whose middle is inside the view. */
async function topLinePos(page: Page, n: number): Promise<number> {
  const { top } = await viewBox(page);
  return slotEditor(page, n).evaluate((el: any, viewTop: number) => {
    const view = el.editor.view;
    const range = document.createRange();
    let best = -1;
    view.state.doc.descendants((node: any, pos: number) => {
      if (best >= 0 || !node.isTextblock) return best < 0;
      for (let at = pos + 1; at < pos + node.nodeSize - 1; at++) {
        const a = view.domAtPos(at, 1);
        const b = view.domAtPos(at + 1, -1);
        range.setStart(a.node, a.offset);
        range.setEnd(b.node, b.offset);
        const r = range.getClientRects()[0];
        if (r && (r.top + r.bottom) / 2 > viewTop + 1) {
          best = at;
          break;
        }
      }
      return false;
    });
    return best;
  }, top);
}

/** Page view on or off, with one click (a key pressed straight after it would rightly end the hold). */
async function toggleView(page: Page) {
  const button = page.getByRole("button", { name: "Page view", exact: true });
  if (await button.count()) return button.click();
  await page.getByRole("button", { name: "More formatting" }).click();
  await button.click();
  await settle(page);
  await page.keyboard.press("Escape");
}
async function setPaged(page: Page, on: boolean) {
  if ((await page.locator(".is-paged").count() > 0) !== on) await toggleView(page);
  await expect(page.locator(on ? ".is-paged" : ".is-continuous")).toHaveCount(1);
  await settle(page);
}

async function openResearch(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
}
async function closeResearch(page: Page) {
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
}
/** A source with a PDF, so a second pane can be opened that leaves the mode on. */
async function addPdfSource(page: Page) {
  const bytes = Buffer.from(await textPdf([["PDF page one"], ["PDF page two"]]));
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Ref PDF");
  await page.locator(".source-item").filter({ hasText: "Ref PDF" }).locator('.source-pdf-field input[type="file"]')
    .setInputFiles({ name: "ref.pdf", mimeType: "application/pdf", buffer: bytes });
  const source = page.locator(".source-item").filter({ hasText: "Ref PDF" });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("ref.pdf", { exact: true })).toBeVisible();
  await closeResearch(page);
}
async function openPdfBeside(page: Page) {
  const source = page.locator(".source-item").filter({ hasText: "Ref PDF" });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
}
async function closePdfPane(page: Page) {
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(1);
}
/** Drags a divider `by` px sideways, in steps, as a hand does. */
async function drag(page: Page, name: string, by: number) {
  const box = (await page.getByRole("separator", { name }).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(x + (by * i) / 8, y);
    await frames(page, 1);
  }
  await page.mouse.up();
}
async function resizeWindow(page: Page, width: number, height: number) {
  const from = page.viewportSize()!.width;
  for (let i = 1; i <= 8; i++) await page.setViewportSize({ width: Math.round(from + ((width - from) * i) / 8), height });
}
const sidebar = (page: Page) => page.getByRole("button", { name: "Toggle sidebar" }).click();
const focusMode = (page: Page) => page.keyboard.press("Shift+ControlOrMeta+f");

type Caret = "on" | "under" | "off";

/**
 * 60 sections, the caret in section 40. "on": mid-view, deep in that section. "under": the caret's line mid-view with
 * the end of section 39 above it. "off": the view in section 43, so the caret is far off screen. Returns the line held.
 */
async function open(page: Page, paged: boolean, caret: Caret, pdf = false) {
  await seedSections(page, { count: SECTIONS, scroll: true, blocks });
  await setPaged(page, paged);
  if (pdf) await addPdfSource(page);
  await showTuckedSidebar(page);
  await row(page, 40).click();
  await expect(slotEditor(page, 40)).toBeFocused();
  await settle(page);
  if (caret !== "off") {
    const pos = await posIn(page, 40, caret === "on" ? "Paragraph 40.15 " : "Paragraph 40.1 ");
    await caretAt(page, 40, pos);
    await scrollLineTo(page, 40, pos, 0.5);
    return { n: 40, pos };
  }
  await caretAt(page, 40, await posIn(page, 40, "Paragraph 40.3 "));
  await showTuckedSidebar(page);
  await row(page, 43).click();
  await settle(page);
  // Back to where the caret was in section 40, then on by hand: the caret stays there.
  await caretAt(page, 40, await posIn(page, 40, "Paragraph 40.3 "));
  await scrollLineTo(page, 43, await posIn(page, 43, "Paragraph 43.20 "), 0.1);
  const pos = await topLinePos(page, 43);
  expect(pos, "a line at the top of the view").toBeGreaterThan(0);
  return { n: 43, pos };
}

async function everyChange(page: Page, n: number, pos: number, paged: boolean) {
  const [width, height] = [page.viewportSize()!.width, page.viewportSize()!.height];
  const check = (label: string, change: () => Promise<unknown>) => holds(page, n, pos, label, change);
  await check("open Research", () => openResearch(page));
  await check("drag the panel divider", () => drag(page, "Resize side panel", -120));
  await check("close Research", () => closeResearch(page));
  await check("hide the sidebar", () => sidebar(page));
  await check("show the sidebar", () => sidebar(page));
  await check("window narrower", () => resizeWindow(page, width - 420, height));
  await check("window wider", () => resizeWindow(page, width, height));
  await check("zoom to 125 %", () => setZoom(page, 125));
  await check("zoom back to 100 %", () => setZoom(page, 100));
  await check(paged ? "Page view off" : "Page view on", () => toggleView(page));
  await check(paged ? "Page view on again" : "Page view off again", () => toggleView(page));
  await check("Focus mode on", () => focusMode(page));
  await check("Focus mode off", () => focusMode(page));
}

for (const [width, height] of [[1440, 900], [2560, 1440]] as const) {
  for (const paged of [true, false]) {
    for (const caret of ["on", "off"] as const) {
      test(`${width}x${height}, ${paged ? "Page view" : "Continuous"}, caret ${caret} screen: no painted frame moves the line`, async ({ page }) => {
        test.setTimeout(300_000);
        await page.setViewportSize({ width, height });
        const { n, pos } = await open(page, paged, caret);
        await everyChange(page, n, pos, paged);
      });
    }
    for (const caret of ["on", "off"] as const) {
      test(`${width}x${height}, ${paged ? "Page view" : "Continuous"}, a second pane (a PDF beside), caret ${caret} screen: no painted frame moves the line`, async ({ page }) => {
        test.setTimeout(300_000);
        await page.setViewportSize({ width, height });
        const { n, pos } = await open(page, paged, caret, true);
        await openResearch(page);
        await settle(page);
        const check = (label: string, change: () => Promise<unknown>) => holds(page, n, pos, label, change);
        await check("open the PDF beside", () => openPdfBeside(page));
        await check("drag the split divider", () => drag(page, "Resize split view", 120));
        // At a narrow window the PDF takes Research's place and there is nothing left to close.
        if (await page.getByRole("button", { name: "Close research" }).isVisible()) await check("close Research with the PDF beside", () => closeResearch(page));
        await check("close the PDF pane", () => closePdfPane(page));
      });
    }
  }
}

for (const paged of [true, false]) {
  test(`the caret's line under the end of the section before, ${paged ? "Page view" : "Continuous"}: no painted frame moves it`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { n, pos } = await open(page, paged, "under");
    await everyChange(page, n, pos, paged);
  });
}

// A change that moves nothing writes no scroll: the next single scroll must still move the hold to the section then read.
// Twenty sections, so all stay live: a change of the live set would hide a miss.
test("scrolled to another section after a change that moved nothing: the line there holds", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await seedSections(page, { count: 20, scroll: true, blocks: (i) => blocks(i === 7 ? 39 : i === 12 ? 42 : 0) });
  await setPaged(page, false);
  await showTuckedSidebar(page);
  await row(page, 8).click();
  await expect(slotEditor(page, 8)).toBeFocused();
  await settle(page);
  await openResearch(page);
  await settle(page);
  await expect(page.locator(".writer-scroll .section-placeholder")).toHaveCount(0);
  // One write, to the middle of section 13; the caret stays in section 8.
  await page.locator(".writer-scroll").evaluate((sc: HTMLElement) => {
    const slot = sc.querySelector<HTMLElement>('.section-slot[data-entry$="000000000013"]')!;
    sc.scrollTop += slot.getBoundingClientRect().top - sc.getBoundingClientRect().top + 600;
  });
  await settle(page);
  await holds(page, 13, await topLinePos(page, 13), "zoom to 125 %", () => setZoom(page, 125));
});

// A click makes its section the current one before the caret is there, and scrolls nothing: the section is picked again
// once the caret is in view. Continuous only: in Page view a sheet's foot keeps the text above out of view.
for (const from of [39, 40]) {
  test(`a click under the end of the section before, the caret until then ${from === 40 ? "further down the same section" : "in that one"}: the caret's line holds`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, false, "under");
    await caretAt(page, 40, await posIn(page, 40, "Paragraph 40.25 "));
    if (from === 39) await caretAt(page, 39, 1);
    const pos = await posIn(page, 40, "Paragraph 40.1 ", 200);
    await scrollLineTo(page, 40, pos, 0.6);
    const at = await slotEditor(page, 40).evaluate((el: any, p: number) => {
      const { left, top, bottom } = el.editor.view.coordsAtPos(p);
      return { x: left + 1, y: (top + bottom) / 2 };
    }, pos);
    await page.mouse.click(at.x, at.y);
    await expect(slotEditor(page, 40)).toBeFocused();
    await settle(page);
    expect(await slotEditor(page, 40).evaluate((el: any) => el.editor.state.selection.head), "the caret is where the click was").toBe(pos);
    await holds(page, 40, pos, "zoom to 125 %", () => setZoom(page, 125));
  });
}

// A section moved in the sidebar leaves the view where it is and scrolls nothing. Twelve sections, so all stay live.
test("the caret's section moved out of view: the line then at the top of the view holds", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSections(page, { count: 12, scroll: true, blocks });
  await setPaged(page, true);
  await showTuckedSidebar(page);
  await row(page, 5).click();
  await expect(slotEditor(page, 5)).toBeFocused();
  await settle(page);
  await caretAt(page, 5, 10);
  await scrollLineTo(page, 5, 10, 0.6);
  await showTuckedSidebar(page);
  await row(page, 5).focus();
  await page.keyboard.press("Alt+ArrowDown");
  await settle(page);
  await holds(page, 6, await topLinePos(page, 6), "zoom to 125 %", () => setZoom(page, 125));
});

// The top stays the top only for the first section's first line. Zoom first: Page view puts the short section on page 2.
test("at the very top, the caret in the first line of a short second section: the caret's line holds", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSections(page, { count: 6, scroll: true, blocks: (i) => blocks(i).slice(0, i === 0 ? 2 : 4) });
  await setPaged(page, false);
  await caretAt(page, 2, 5);
  await page.locator(".writer-scroll").evaluate((sc: HTMLElement) => { sc.scrollTop = 0; });
  await settle(page);
  await holds(page, 2, 5, "zoom to 125 %", () => setZoom(page, 125));
  await holds(page, 2, 5, "zoom to 100 %", () => setZoom(page, 100));
  await page.locator(".writer-scroll").evaluate((sc: HTMLElement) => { sc.scrollTop = 0; });
  await settle(page);
  await holds(page, 2, 5, "Page view on", () => toggleView(page));
});

// A jump must win over a hold that is running: the hold is kept busy by something growing above, then the app jumps.
for (const [name, held, target] of [
  ["from the caret's section to a far one", "on", 12],
  ["from a section read with the caret elsewhere back to the caret's", "off", 40],
  ["from a section read with the caret elsewhere to a far one", "off", 12],
  ["to the section held, its caret already at the start", "start", 40],
] as const) {
  test(`a jump ${name} while a line is being put back is not taken back`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const caret = async () => {
      const pos = held === "start" ? 1 : await posIn(page, 40, "Paragraph 40.15 ");
      await caretAt(page, 40, pos);
      await scrollLineTo(page, 40, pos, 0.5);
    };
    await open(page, false, held === "off" ? "off" : "on");
    if (held === "start") await caret();
    await showTuckedSidebar(page);
    for (const wait of [1, 2, 6]) {
      // A5: a row puts back where its section was left. For the caret's section read elsewhere, leave it at its top
      // first: after a rest that follows the set-up's focus call the row went elsewhere (inferred: the focus scrolls).
      if (held === "off" && target === 40) {
        await page.locator(".section-slot").filter({ has: slotEditor(page, 40) }).evaluate((slot) => slot.scrollIntoView({ block: "start" }));
        await page.waitForTimeout(400);
        await scrollLineTo(page, 43, await posIn(page, 43, "Paragraph 43.20 "), 0.1);
        await showTuckedSidebar(page);
      }
      // For the section held, where it was left is where it is, not its top.
      const want = held !== "start" ? 0 : await page.locator(".section-slot", { has: page.getByRole("textbox", { name: `Writing editor, Section ${target}`, exact: true }) })
        .evaluate((slot) => slot.getBoundingClientRect().top - slot.closest(".writer-scroll")!.getBoundingClientRect().top);
      const atTop = await page.evaluate(([title, frames]: [string, number]) => new Promise<number>((resolve) => {
        const sc = document.querySelector<HTMLElement>(".writer-scroll")!;
        const filler = document.createElement("div");
        sc.querySelector(".editor-viewport")!.before(filler);
        const button = [...document.querySelectorAll<HTMLElement>(".sidebar .entry-main")].find((el) => el.textContent === title)!;
        let n = 0;
        const step = () => {
          // Nothing is pressed or typed: the click is the app's own jump.
          if (++n === frames + 1) button.click();
          if (n < 14) {
            filler.style.height = `${n * 3}px`;
            requestAnimationFrame(step);
          } else setTimeout(() => {
            const slot = [...sc.querySelectorAll<HTMLElement>(".section-slot")].find((s) => s.querySelector(`[aria-label="Writing editor, ${title}"]`));
            const at = slot ? slot.getBoundingClientRect().top - sc.getBoundingClientRect().top : Infinity;
            filler.remove();
            resolve(at);
          }, 400);
        };
        document.querySelector<HTMLElement>(".writer")!.style.marginRight = frames === 2 ? "" : "90px";
        requestAnimationFrame(step);
      }), [`Section ${target}`, wait] as [string, number]);
      // At the view's top, give or take what grew above it after the jump.
      expect.soft(Math.abs(atTop - want), `${wait} frames after: Section ${target}'s top is at ${Math.round(want)} px`).toBeLessThanOrEqual(60);
      await settle(page);
      await showTuckedSidebar(page);
      // Away again, to where the next round starts.
      if (held !== "off") {
        await row(page, 40).click();
        await settle(page);
        await caret();
      } else {
        await row(page, 43).click();
        await settle(page);
        await caretAt(page, 40, await posIn(page, 40, "Paragraph 40.3 "));
        await scrollLineTo(page, 43, await posIn(page, 43, "Paragraph 43.20 "), 0.1);
      }
      await showTuckedSidebar(page);
    }
  });
}

// The same for a row that goes to the top of the section held, its caret already at the start: one not yet left, so with no
// place of its own (A5). The held editor stays the same, so the hold must be let go before it is picked again.
for (const wait of [1, 6]) {
  test(`a jump to the top of the section held, ${wait} frames into a hold, is not taken back`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSections(page, { count: SECTIONS, scroll: true, blocks });
    await setPaged(page, false);
    await showTuckedSidebar(page);
    // Section 39 is at the view's top, so Section 40, half way down, is drawn and not yet noted as read.
    await page.locator(".writer-scroll").evaluate((sc) => {
      const slot = sc.querySelector('.section-slot[data-entry$="000000000040"]')!;
      sc.scrollTop += slot.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight / 2;
    });
    await expect(slotEditor(page, 40)).toHaveCount(1);
    await settle(page);
    const top = await page.evaluate((wait) => new Promise<number>((resolve) => {
      const sc = document.querySelector<HTMLElement>(".writer-scroll")!;
      const el = document.querySelector<any>('[aria-label="Writing editor, Section 40"]');
      const row = [...document.querySelectorAll<HTMLElement>(".sidebar .entry-main")].find((r) => r.textContent === "Section 40")!;
      const filler = document.createElement("div");
      sc.querySelector(".editor-viewport")!.before(filler);
      el.focus({ preventScroll: true });
      el.editor.commands.setTextSelection(1);
      let n = -2; // two frames for the caret's section to become the one held; under the 150 ms after which it is noted
      const step = () => {
        if (n === 0) document.querySelector<HTMLElement>(".writer")!.style.marginRight = "90px";
        if (++n === wait + 1) row.click();
        if (n > 0) filler.style.height = `${n * 3}px`;
        if (n < 14) requestAnimationFrame(step);
        else setTimeout(() => {
          resolve(el.closest(".section-slot").getBoundingClientRect().top - sc.getBoundingClientRect().top);
          filler.remove();
        }, 400);
      };
      requestAnimationFrame(step);
    }), wait);
    // At the view's top, give or take what grew above it after the jump.
    expect(Math.abs(top), "Section 40's top is at the view's top").toBeLessThanOrEqual(60);
  });
}
