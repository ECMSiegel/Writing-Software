import { writeFileSync } from "node:fs";
import { test, expect, type Locator, type Page } from "@playwright/test";
import {
  create,
  dense,
  measurePages,
  ownerShape,
  para,
  pngColumn,
  seedBlocks,
  select,
  setZoom,
  settle,
  setPageView,
} from "./pages-helpers";

// Owner report (wave 4 item 1, 1.png): below 100 % zoom the page breaks look
// lost -- text that belongs on page 2 sits on what looks like page 1. Two
// things must hold at every toolbar zoom: the spacers put each page's first
// line where its text area begins (layout), and the paper draws its grey gaps
// where those pages are (pixels).

test.describe("page view at every toolbar zoom", () => {
  test.use({ viewport: { width: 1240, height: 840 } });

  test("page starts and drawn page gaps hold at 50, 75, 125 and 150 %", async ({ page }) => {
    test.setTimeout(240_000);
    await create(page, "Zoom pages");
    // The owner's shape first (a word, empty lines, short lines), then about
    // twelve pages of long paragraphs.
    await seedBlocks(page, [...ownerShape(1), ...dense(90)]);
    const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
    await setPageView(page, true);
    await expect.poll(async () => (await measurePages(editor)).spacers).toBeGreaterThan(10);
    await settle(page);
    const base = await measurePages(editor);

    for (const zoom of [100, 50, 75, 125, 150]) {
      await setZoom(page, zoom);
      await settle(page);
      await settle(page);
      const g = await measurePages(editor);
      test.info().annotations.push({
        type: "starts",
        description: `toolbar ${zoom} %: max |layout| ${Math.max(0, ...g.starts.map((x) => Math.abs(x.layout)))}, max |drawn| ${Math.max(0, ...g.starts.map((x) => Math.abs(x.drawn))).toFixed(2)}, crossings ${g.crossings.length}, worst ${JSON.stringify(g.starts.filter((x) => Math.abs(x.layout) > 1 || Math.abs(x.drawn) > 1).slice(0, 4))}`,
      });
      // At 1240 px the 125 % and 150 % pages are scaled to fit (about 1.15).
      expect(g.zoom, `zoom ${zoom}`).toBeLessThanOrEqual(zoom / 100 + 0.0005);
      test.info().annotations.push({ type: "zoom", description: `toolbar ${zoom} %: paper zoom ${g.zoom}` });
      // The plan does not depend on zoom: same number of pages.
      expect(g.spacers, `zoom ${zoom} spacers`).toBe(base.spacers);
      for (const start of g.starts) {
        expect.soft(Math.abs(start.layout), `zoom ${zoom} page ${start.page} layout`).toBeLessThanOrEqual(1);
        expect.soft(Math.abs(start.drawn), `zoom ${zoom} page ${start.page} drawn`).toBeLessThanOrEqual(1);
      }
      expect.soft(g.crossings, `zoom ${zoom} crossings`).toEqual([]);

      // Pixels: for the first three gaps, a column in the paper's left margin
      // is paper-coloured down to page k's foot and grey across the gap, and
      // the gap sits where the spacers say page k + 1 begins.
      for (let k = 0; k < 3; k++) {
        const where = await editor.evaluate(
          (surface: HTMLElement, { k }) => {
            const paper = surface.closest<HTMLElement>(".editor-paper")!;
            const scroller = surface.closest<HTMLElement>(".writer-scroll") ?? surface.closest<HTMLElement>(".is-paged")!;
            const vars = getComputedStyle(paper);
            const num = (name: string) => parseFloat(vars.getPropertyValue(name)) || 0;
            const zoom = parseFloat(vars.zoom) || 1;
            const height = num("--page-height");
            const pitch = height + num("--page-gap");
            // Bring the gap to the middle of the visible area.
            const before = paper.getBoundingClientRect();
            const ratio = paper.offsetWidth ? before.width / paper.offsetWidth : 1;
            const toScreen = Math.abs(ratio - zoom) <= Math.abs(ratio - 1) ? 1 : zoom;
            const gapTop = before.top * toScreen + (k * pitch + height) * zoom;
            const view = scroller.getBoundingClientRect();
            scroller.scrollTop += gapTop - (view.top + view.height / 2);
            const r = paper.getBoundingClientRect();
            const top = r.top * toScreen;
            return {
              zoom,
              left: r.left * toScreen,
              gapTop: top + (k * pitch + height) * zoom,
              gapBottom: top + (k + 1) * pitch * zoom,
              viewTop: view.top,
              viewBottom: view.bottom,
            };
          },
          { k },
        );
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const y0 = Math.max(where.viewTop, Math.floor(where.gapTop - 60));
        const y1 = Math.min(where.viewBottom, Math.ceil(where.gapBottom + 60));
        const png = await page.screenshot({
          clip: { x: Math.round(where.left), y: y0, width: 12, height: y1 - y0 },
        });
        const column = await pngColumn(page, png, 6);
        const paperColour = column[0];
        const isPaper = (c: number[]) => c.every((v, i) => Math.abs(v - paperColour[i]) <= 3);
        // First grey row and first paper row after it, in screen px.
        let greyTop = -1;
        let greyBottom = -1;
        column.forEach((c, y) => {
          if (greyTop < 0 && !isPaper(c)) greyTop = y0 + y;
          else if (greyTop >= 0 && greyBottom < 0 && isPaper(c)) greyBottom = y0 + y;
        });
        const label = `zoom ${zoom} gap ${k + 1}: expected ${where.gapTop.toFixed(1)}-${where.gapBottom.toFixed(1)}, drawn ${greyTop}-${greyBottom}`;
        test.info().annotations.push({ type: "gap", description: label });
        expect.soft(Math.abs(greyTop - where.gapTop), label).toBeLessThanOrEqual(2);
        expect.soft(Math.abs(greyBottom - where.gapBottom), label).toBeLessThanOrEqual(2);
      }
    }
  });
});

// Card FX-11 (ledger FX-k). The 0.6.0 hand check (NATIVE step 10) saw HT Long's
// page 4 end at "Bullet item 26" at 50 % and 100 %, at 22 at 125 % and at 20 at
// 150 % (System face, 14 pt, 2560 px wide), and a zoom change left the view at
// another place. These tests build HT Long's shape at 2560 x 1415, where the
// page is never scaled to fit, and compare page ends and line wraps at every zoom.

const FILLER_TAILS = [
  "Harbour ledger records each ship that came in and what it carried along the river the.",
  "Ledger records each ship that came in and what it carried along the river the harbour.",
  "Records each ship that came in and what it carried along the river the harbour ledger.",
  "Each ship that came in and what it carried along the river the harbour ledger records.",
  "The harbour ledger records each ship that came in and what it carried along the river.",
];
const filler = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => para(`Filler paragraph ${from + i}. ${FILLER_TAILS[(from + i - 1) % 5]}`));
const listItem = (text: string) => ({ type: "listItem", content: [para(text)] });
const count = (n: number, make: (k: number) => unknown) => Array.from({ length: n }, (_, i) => make(i + 1));
const tableRow = (type: string, ...cells: string[]) => ({
  type: "tableRow",
  content: cells.map((text) => ({ type, content: [para(text)] })),
});
const QUOTE_LINE = "A quoted line of text that runs across the width of the page.";

/** HT Long (0.6.0 hand check, ht-long.html) without its merged-cell table, which the import flattened (S1). */
function htLong() {
  return [
    ...filler(1, 35),
    { type: "bulletList", content: count(40, (k) => listItem(`Bullet item ${k}`)) },
    ...filler(36, 50),
    { type: "blockquote", content: count(4, (k) => para(`Quoted paragraph ${k}. ${QUOTE_LINE} ${QUOTE_LINE} ${QUOTE_LINE}`)) },
    ...filler(51, 60),
    {
      type: "codeBlock",
      content: [{ type: "text", text: count(40, (k) => `line ${String(k).padStart(2, "0")}: value = compute(${k}) + offset`).join("\n") }],
    },
    ...filler(61, 70),
    {
      type: "table",
      content: [
        tableRow("tableHeader", "Name", "Column B", "Column C"),
        ...count(30, (k) => tableRow("tableCell", `Row ${k}`, `Cell B${k}`, `Cell C${k}`)),
      ],
    },
    ...filler(71, 80),
    { type: "orderedList", content: count(30, (k) => listItem(`Numbered item ${k}`)) },
    ...filler(81, 100),
  ];
}

/** Stores document settings on the preview project (before `seedBlocks`, which keeps them and reloads). */
async function storeDocumentSettings(page: Page, settings: Record<string, unknown>) {
  await page.evaluate((settings) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.documentSettings = { ...(p.documentSettings ?? {}), ...settings };
    localStorage.setItem(key, JSON.stringify(p));
  }, settings);
}

async function openHtLong(page: Page, settings: Record<string, unknown>) {
  await create(page, "HT Long");
  await storeDocumentSettings(page, settings);
  await seedBlocks(page, htLong());
  await setPageView(page, true);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await expect.poll(async () => (await measurePages(editor)).spacers).toBeGreaterThan(5);
  return editor;
}

type Break = { page: number; pos: number; inline: boolean; nested: boolean; before: string; after: string };
type ZoomState = {
  zoom: number;
  pageScale: number;
  pageCount: number;
  breaks: Break[];
  /** Where each line of every filler and quoted paragraph starts (character offsets), by paragraph. */
  lines: Record<string, number[]>;
  /** Filler paragraph 1's first line, unzoomed px (glyph advance at this zoom). */
  firstLineWidth: number;
  font: { family: string; size: string; opticalSizing: string };
};

/** Page breaks (spacer positions and the text either side), line wraps and the face, as drawn now. */
function zoomState(editor: Locator): Promise<ZoomState> {
  return editor.evaluate((el: any) => {
    const view = el.editor.view;
    const doc = view.state.doc;
    const paper = el.closest(".editor-paper") as HTMLElement;
    const vars = getComputedStyle(paper);
    const zoom = parseFloat(vars.zoom) || 1;
    const ratio = paper.offsetWidth ? paper.getBoundingClientRect().width / paper.offsetWidth : 1;
    const scale = Math.abs(ratio - zoom) <= Math.abs(ratio - 1) ? zoom : 1;
    const clip = (s: string) => s.replace(/\s+/g, " ").trim();
    const breaks: Break[] = [];
    for (const spacer of el.querySelectorAll(".page-spacer") as Iterable<HTMLElement>) {
      const parent = spacer.parentNode!;
      let pos = NaN;
      try {
        pos = view.posAtDOM(parent, Array.prototype.indexOf.call(parent.childNodes, spacer));
      } catch {
        // NaN: the comparison shows it
      }
      const ok = Number.isFinite(pos);
      breaks.push({
        page: Number(spacer.dataset.page),
        pos,
        inline: !!spacer.dataset.inline,
        nested: !!spacer.dataset.nested,
        before: ok ? clip(doc.textBetween(Math.max(0, pos - 60), pos, " / ", " ")).slice(-36) : "",
        after: ok ? clip(doc.textBetween(pos, Math.min(doc.content.size, pos + 60), " / ", " ")).slice(0, 36) : "",
      });
    }
    // Where every line of every filler and quoted paragraph starts (character offsets in its text).
    const lines: Record<string, number[]> = {};
    let firstLineWidth = 0;
    const range = document.createRange();
    for (const p of el.querySelectorAll(":scope > p, :scope > blockquote > p") as Iterable<HTMLElement>) {
      const name = /^(Filler|Quoted) paragraph (\d+)/.exec(p.textContent ?? "");
      if (!name) continue;
      const key = `${name[1].toLowerCase()} ${name[2]}`;
      const starts: number[] = [];
      let lastTop = -Infinity;
      let offset = 0;
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        for (let k = 0; k < node.data.length; k++) {
          range.setStart(node, k);
          range.setEnd(node, k + 1);
          const r = range.getClientRects()[0];
          if (r && r.height && r.top - lastTop > r.height / 2) {
            starts.push(offset + k);
            lastTop = r.top;
          }
        }
        offset += node.data.length;
      }
      if (key === "filler 1") {
        range.selectNodeContents(p);
        const first = [...range.getClientRects()].find((r) => r.height);
        firstLineWidth = first ? Math.round((first.width / scale) * 100) / 100 : 0;
      }
      lines[key] = starts;
    }
    const surface = getComputedStyle(el);
    return {
      zoom,
      pageScale: parseFloat(vars.getPropertyValue("--page-scale")) || 1,
      pageCount: Number(vars.getPropertyValue("--page-count")) || 1,
      breaks,
      lines,
      firstLineWidth,
      font: { family: surface.fontFamily, size: surface.fontSize, opticalSizing: surface.fontOpticalSizing },
    };
  });
}

/** Waits until two reads a settle apart give the same breaks (the plugin re-measures a few frames). */
async function stableState(page: Page, editor: Locator) {
  let previous = "";
  for (let i = 0; i < 10; i++) {
    await settle(page);
    const state = await zoomState(editor);
    const key = JSON.stringify([state.breaks, state.pageCount]);
    if (key === previous) return state;
    previous = key;
  }
  return zoomState(editor);
}

const breakKey = (b: Break) => `${b.page}@${b.pos}${b.inline ? " inline" : ""}${b.nested ? " nested" : ""}`;

// Each case fails today, by cause (a) of card FX-11 (docs/agent-work/2026-12-13-0.7.0/notes/FX-11.md):
// the engine lays the page out at its drawn size, so the System face changes optical size and table
// borders snap to whole device pixels. The owner picks a route; until then the cases are marked as
// failing where they fail (they still run, and turn red the day a fix makes them pass).
const FACES = [
  { name: "System face at 14 pt (the hand check's)", settings: { font: "sans", fontSize: 14 }, failsIn: ["chromium", "webkit"] },
  // Blank stores font "sans" at 12 pt: the interface font, which is the System stack by default.
  { name: "the default face (Blank: the System stack at 12 pt)", settings: {}, failsIn: ["webkit"] },
  // No optical sizes: tells the face from the zoom (its table still moves by a row).
  { name: "Times New Roman at 14 pt", settings: { font: "serif", fontSize: 14 }, failsIn: ["chromium", "webkit"] },
];

test.describe("FX-11: page breaks and line wraps at every zoom (2560 x 1415)", () => {
  test.use({ viewport: { width: 2560, height: 1415 } });

  for (const face of FACES) {
    test(`HT Long's page ends, table rows and line wraps are the same at 50, 100, 125 and 150 % -- ${face.name}`, async ({ page, browserName }) => {
      test.fail(face.failsIn.includes(browserName), "FX-11 cause (a): layout at the drawn size; see notes/FX-11.md");
      test.setTimeout(240_000);
      const editor = await openHtLong(page, face.settings);
      const states: ZoomState[] = [];
      for (const zoom of [100, 50, 125, 150]) {
        await setZoom(page, zoom);
        const state = await stableState(page, editor);
        states.push(state);
        writeFileSync(test.info().outputPath(`zoom-${zoom}.json`), JSON.stringify(state, null, 1));
        test.info().annotations.push({
          type: `zoom ${zoom}`,
          description: `paper zoom ${state.zoom}, fit ${state.pageScale}, ${state.pageCount} pages, font ${state.font.size} ${state.font.family} (optical sizing ${state.font.opticalSizing}), filler 1 first line ${state.firstLineWidth} px; page ends: ${state.breaks
            .slice(0, 8)
            .map((b) => `p${b.page - 1} ends "${b.before}"`)
            .join("; ")}`,
        });
      }
      const [base, ...rest] = states;
      // 2560 px is wide enough for a 150 % page: no fit scale on top of the zoom.
      for (const s of states) expect(s.pageScale, `fit scale at zoom ${s.zoom}`).toBe(1);
      for (const s of rest) {
        const at = `${Math.round(s.zoom * 100)} % against 100 %`;
        expect.soft(s.pageCount, `page count at ${at}`).toBe(base.pageCount);
        expect.soft(s.breaks.map(breakKey), `page breaks at ${at}`).toEqual(base.breaks.map(breakKey));
        // The first table row on each page the table reaches.
        const rows = (x: ZoomState) => x.breaks.filter((b) => /^Row \d+/.test(b.after)).map((b) => `p${b.page}: ${b.after.split(" / ")[0]}`);
        expect.soft(rows(s), `table rows at ${at}`).toEqual(rows(base));
        const wraps = Object.keys(base.lines).filter((k) => String(s.lines[k]) !== String(base.lines[k]));
        expect.soft(wraps.map((k) => `${k}: lines start at ${base.lines[k]} at 100 %, at ${s.lines[k]} here`), `line wraps at ${at}`).toEqual([]);
      }
    });
  }

  test("a zoom change keeps the line at the top of the view, there and back (R6)", async ({ page }) => {
    test.setTimeout(240_000);
    const editor = await openHtLong(page, { font: "sans", fontSize: 14 });
    await setZoom(page, 50);
    await stableState(page, editor);
    // The caret in filler paragraph 3, which is off screen once the view is scrolled.
    const caretAt = await editor.evaluate((el: any) => {
      let at = -1;
      el.editor.state.doc.descendants((node: any, pos: number) => {
        if (at < 0 && node.isTextblock && node.textContent.startsWith("Filler paragraph 3.")) at = pos + 6;
        return at < 0;
      });
      return at;
    });
    await select(editor, caretAt);
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    const saved = () =>
      page.evaluate(() => {
        const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
        const p = JSON.parse(localStorage.getItem(key)!);
        return { entries: p.entries.map((e: any) => ({ id: e.id, content: e.content })), pageLayout: p.pageLayout, documentSettings: p.documentSettings };
      });
    const savedBefore = await saved();
    // Where a document position's line sits, in screen px from the view's top (below the pinned ruler strip).
    const lineAt = (pos: number) =>
      editor.evaluate((el: any, pos: number) => {
        const scroller = el.closest(".writer-scroll") as HTMLElement;
        const strip = scroller.querySelector(".ruler-strip");
        const top = Math.max(scroller.getBoundingClientRect().top, strip?.getBoundingClientRect().bottom ?? -Infinity);
        const probe = document.createElement("div");
        probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
        document.body.appendChild(probe);
        const unzoomed = probe.getBoundingClientRect().width > 75;
        probe.remove();
        const zoom = parseFloat(getComputedStyle(el.closest(".editor-paper")).zoom) || 1;
        const k = unzoomed ? zoom : 1;
        const c = el.editor.view.coordsAtPos(pos);
        const doc = el.editor.state.doc;
        return {
          offset: Math.round(c.top * k - top),
          line: Math.round((c.bottom - c.top) * k),
          text: doc.textBetween(pos, Math.min(doc.content.size, pos + 30), " / ", " "),
        };
      }, pos);
    const anchor = {
      pos: await editor.evaluate((el: any) => {
        let at = -1;
        el.editor.state.doc.descendants((node: any, pos: number) => {
          if (at < 0 && node.isTextblock && node.textContent === "Numbered item 5") at = pos + 1;
          return at < 0;
        });
        return at;
      }),
    };
    expect(anchor.pos).toBeGreaterThan(0);
    // The view: "Numbered item 5" at its top (NATIVE: the view moved from the numbered list to the bulleted list).
    const start = await lineAt(anchor.pos);
    await editor.evaluate((el: HTMLElement, by: number) => {
      (el.closest(".writer-scroll") as HTMLElement).scrollTop += by;
    }, start.offset);
    await settle(page);
    const at50 = await lineAt(anchor.pos);
    expect(at50.text).toContain("Numbered item 5");
    expect(Math.abs(at50.offset)).toBeLessThanOrEqual(at50.line);

    await setZoom(page, 150);
    await stableState(page, editor);
    const at150 = await lineAt(anchor.pos);
    test.info().annotations.push({ type: "150 %", description: `"${at50.text}" sits ${at150.offset} px from the view's top (line ${at150.line} px)` });
    expect.soft(Math.abs(at150.offset), `at 150 % the line "${at50.text}" is ${at150.offset} px from the view's top`).toBeLessThanOrEqual(at150.line);

    await setZoom(page, 50);
    await stableState(page, editor);
    const back = await lineAt(anchor.pos);
    test.info().annotations.push({ type: "50 % again", description: `"${at50.text}" sits ${back.offset} px from the view's top (line ${back.line} px)` });
    expect.soft(Math.abs(back.offset), `back at 50 % the line "${at50.text}" is ${back.offset} px from the view's top`).toBeLessThanOrEqual(back.line);
    // The caret and the saved project are what they were.
    expect(await editor.evaluate((el: any) => [el.editor.state.selection.from, el.editor.state.selection.to])).toEqual([caretAt, caretAt]);
    await settle(page);
    expect(await saved()).toEqual(savedBefore);
  });

  test("pictures: page 4's end at 50 % and 150 %, light and dark, at the four sizes", async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    const editor = await openHtLong(page, { font: "sans", fontSize: 14 });
    for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]]) {
      await page.setViewportSize({ width, height });
      for (const zoom of [50, 150]) {
        await setZoom(page, zoom);
        await stableState(page, editor);
        // Page 4's foot and page 5's head in the middle of the view.
        await editor.evaluate((el: HTMLElement) => {
          const spacer = el.querySelector<HTMLElement>('.page-spacer[data-page="5"]')!;
          const scroller = el.closest(".writer-scroll") as HTMLElement;
          const view = scroller.getBoundingClientRect();
          scroller.scrollTop += spacer.getBoundingClientRect().top - (view.top + view.height / 2);
        });
        for (const scheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await settle(page);
          await page.screenshot({ path: testInfo.outputPath(`fx11-page4-end-${zoom}-${scheme}-${width}x${height}.png`) });
        }
        await page.emulateMedia({ colorScheme: "light" });
      }
    }
  });
});
