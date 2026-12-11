import { writeFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { create, dense, seedBlocks, select, setPageView, settle } from "./pages-helpers";

// Card RP-18 (probe, no product change): where the caret goes and where it is
// drawn at the end of a page's last line when a paragraph is split across a
// page gap. The split is a `span.page-spacer[data-inline]` (a block box) between
// two text nodes of one paragraph; P is its document position, the end of page
// 1's last line and the start of page 2's first line at once.
//
// Every finding is RECORDED, not asserted (only the setup is asserted), so the
// run goes to the end. Each sample is printed as one `RP18-OBS {json}` line and
// all of them are attached as `observations.json`. Chromium is not WebKit: the
// drawn caret here says nothing certain about the Mac app.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const SPACER = ":scope > p > .page-spacer[data-inline]";

type Read = Record<string, unknown> & { head: number; P: number; spacerTop: number; spacerBottom: number };

/** The editor's caret, the DOM selection described against the spacer, and the rectangles the page reports. */
const read = (page: Page): Promise<Read> =>
  editorOf(page).evaluate((el: any, selector: string) => {
    const view = el.editor.view;
    const { head, anchor } = el.editor.state.selection;
    const spacer = el.querySelector(selector) as HTMLElement;
    const parent = spacer.parentNode as HTMLElement;
    const index = [...parent.childNodes].indexOf(spacer);
    const P = view.posAtDOM(parent, index);
    const sr = spacer.getBoundingClientRect();
    const sel = getSelection()!;
    const node = sel.anchorNode;
    const offset = sel.anchorOffset;
    let dom = "none";
    if (node && spacer.contains(node)) dom = "inside the spacer";
    else if (node === parent) dom = offset === index ? "paragraph, just before the spacer" : offset === index + 1 ? "paragraph, just after the spacer" : `paragraph, child ${offset}`;
    else if (node && node.nodeType === Node.TEXT_NODE && parent.contains(node)) {
      const before = !!(node.compareDocumentPosition(spacer) & Node.DOCUMENT_POSITION_FOLLOWING);
      const len = (node as Text).data.length;
      const at = offset === len ? "end" : offset === 0 ? "start" : `offset ${offset} of ${len}`;
      dom = `text ${before ? "before" : "after"} the spacer, at its ${at}`;
    } else if (node) dom = `elsewhere (${node.nodeName})`;
    let domPos: number | null = null;
    try {
      domPos = node ? view.posAtDOM(node, offset) : null;
    } catch {
      domPos = null;
    }
    let range: number | null = null;
    if (sel.rangeCount) {
      const rects = sel.getRangeAt(0).getClientRects();
      const r = rects.length ? rects[rects.length - 1] : sel.getRangeAt(0).getBoundingClientRect();
      range = r && r.height ? Math.round(r.top * 10) / 10 : null;
    }
    const side = (top: number | null) =>
      top === null ? "unknown" : top < sr.top ? "page 1 (above the gap)" : top >= sr.bottom - 1 ? "page 2 (below the gap)" : "in the gap";
    const pmBefore = view.coordsAtPos(head, -1).top;
    const pmAfter = view.coordsAtPos(head, 1).top;
    return {
      head,
      anchor,
      P,
      headMinusP: head - P,
      charBeforeHead: JSON.stringify(el.editor.state.doc.textBetween(Math.max(head - 1, 0), head)),
      dom,
      domOffset: offset,
      domPos,
      focused: view.hasFocus() as boolean,
      rangeTop: range,
      rangePage: side(range),
      pmTopSideBefore: Math.round(pmBefore * 10) / 10,
      pmTopSideAfter: Math.round(pmAfter * 10) / 10,
      pmPage: side(pmAfter),
      spacerTop: Math.round(sr.top * 10) / 10,
      spacerBottom: Math.round(sr.bottom * 10) / 10,
    };
  }, SPACER);

/** Bounding box of the pixels that differ between two PNGs (decoded in the page). */
const diffBox = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async ({ a, b }) => {
      const load = async (src: string) => {
        const img = new Image();
        img.src = "data:image/png;base64," + src;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, img.width, img.height);
      };
      const [x, y] = [await load(a), await load(b)];
      let top = Infinity, bottom = -1, left = Infinity, right = -1;
      for (let row = 0; row < x.height; row++)
        for (let col = 0; col < x.width; col++) {
          const i = (row * x.width + col) * 4;
          const d = Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]);
          if (d > 60) {
            top = Math.min(top, row);
            bottom = Math.max(bottom, row);
            left = Math.min(left, col);
            right = Math.max(right, col);
          }
        }
      return bottom < 0 ? null : { top, bottom, left, right };
    },
    { a: a.toString("base64"), b: b.toString("base64") },
  );

/** Where the caret is drawn: a screenshot with the caret shown against one with it hidden, a few tries for the blink. */
async function drawnCaret(page: Page, r: Read) {
  const box = (await editorOf(page).boundingBox())!;
  const vp = page.viewportSize()!;
  const y = Math.max(0, r.spacerTop - 90);
  const clip = { x: Math.max(0, box.x), y, width: Math.min(box.width, vp.width - Math.max(0, box.x)), height: Math.min(r.spacerBottom + 60, vp.height) - y };
  const hidden = await page.screenshot({ clip, caret: "hide", scale: "css" });
  for (let i = 0; i < 8; i++) {
    const shown = await page.screenshot({ clip, caret: "initial", scale: "css" });
    const d = await diffBox(page, hidden, shown);
    if (d) {
      const top = clip.y + d.top;
      const bottom = clip.y + d.bottom + 1;
      const where = bottom <= r.spacerTop + 1 ? "page 1 (above the gap)" : top >= r.spacerBottom - 1 ? "page 2 (below the gap)" : "in the gap";
      return { drawnTop: top, drawnLeft: Math.round(clip.x + d.left), drawnPage: where, tries: i + 1 };
    }
    await page.waitForTimeout(150);
  }
  return { drawnTop: null, drawnPage: "not seen in 8 tries" };
}

/** Polls (in the page, up to `ms`) until the editor's head is no longer `from`; false on time-out. */
const headLeaves = (page: Page, from: number, ms = 1500) =>
  editorOf(page).evaluate(
    (el: any, [from, ms]: number[]) =>
      new Promise<boolean>((resolve) => {
        const started = performance.now();
        const check = () => {
          if (el.editor.state.selection.head !== from) requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
          else if (performance.now() - started > ms) resolve(false);
          else requestAnimationFrame(check);
        };
        check();
      }),
    [from, ms],
  );

/**
 * Records every DOM caret the page reports (each `selectionchange`) from now on, with the editor's head at
 * that moment, so a caret the browser puts at the end of page 1's line and the editor then moves shows up.
 */
const trailStart = (page: Page) =>
  editorOf(page).evaluate((el: any, s: string) => {
    const w = window as any;
    if (w.__rp18Stop) w.__rp18Stop();
    w.__rp18Trail = [];
    const t0 = performance.now();
    const listen = () => {
      const spacer = el.querySelector(s) as HTMLElement;
      const sel = getSelection()!;
      const node = sel.anchorNode;
      let where = node ? node.nodeName : "none";
      if (node && node.nodeType === Node.TEXT_NODE && spacer.parentNode!.contains(node))
        where = (node.compareDocumentPosition(spacer) & Node.DOCUMENT_POSITION_FOLLOWING ? "text before" : "text after") + ` @${sel.anchorOffset}/${(node as Text).data.length}`;
      else if (node === spacer.parentNode) where = `paragraph @${sel.anchorOffset} (spacer is child ${[...spacer.parentNode!.childNodes].indexOf(spacer)})`;
      w.__rp18Trail.push(`${Math.round(performance.now() - t0)}ms dom=${where} head=${el.editor.state.selection.head}`);
    };
    document.addEventListener("selectionchange", listen);
    w.__rp18Stop = () => document.removeEventListener("selectionchange", listen);
  }, SPACER);
const trailRead = (page: Page) => page.evaluate(() => ((window as any).__rp18Trail ?? []).join(" | ") as string);

const spacerIntoView = (page: Page) =>
  editorOf(page).evaluate((el: HTMLElement, s: string) => el.querySelector(s)!.scrollIntoView({ block: "center" }), SPACER);

test("RP-18 probe: the caret at the end of a page's last line in a split paragraph", async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const rows: Record<string, unknown>[] = [];
  const editor = editorOf(page);

  await create(page, "Caret probe");
  await seedBlocks(page, dense(30));
  await setPageView(page, true);
  // RP-17b: focus first and let ProseMirror's 20 ms post-focus timer pass before any key.
  await editor.evaluate((el: any) => el.editor.commands.focus());
  await expect.poll(() => editor.evaluate((el: any) => el.editor.view.hasFocus() as boolean)).toBe(true);
  await settle(page);
  await settle(page);
  await expect.poll(() => editor.evaluate((el: HTMLElement, s: string) => !!el.querySelector(s), SPACER), "a top-level paragraph is split across a page gap").toBe(true);

  const fixture = await editor.evaluate((el: any, s: string) => {
    const view = el.editor.view;
    const spacer = el.querySelector(s) as HTMLElement;
    const parent = spacer.parentNode!;
    const P = view.posAtDOM(parent, [...parent.childNodes].indexOf(spacer));
    const doc = el.editor.state.doc;
    const lineTop = (pos: number) => view.coordsAtPos(pos, 1).top;
    return {
      P,
      split: Number(spacer.dataset.split),
      height: parseFloat(spacer.style.height),
      page: spacer.dataset.page,
      tailOfPage1: JSON.stringify(doc.textBetween(P - 24, P)),
      headOfPage2: JSON.stringify(doc.textBetween(P, P + 24)),
      charAtPminus1: JSON.stringify(doc.textBetween(P - 1, P)),
      charAtP: JSON.stringify(doc.textBetween(P, P + 1)),
      whiteSpace: getComputedStyle(spacer.parentElement!).whiteSpace,
      topOfPminus6: lineTop(P - 6),
      spacerTop: spacer.getBoundingClientRect().top,
    };
  }, SPACER);
  console.log("RP18-FIXTURE " + JSON.stringify({ repeat: testInfo.repeatEachIndex, ...fixture }));
  const P = fixture.P;
  expect(fixture.topOfPminus6, "P-6 is on page 1's last line (above the spacer)").toBeLessThan(fixture.spacerTop);

  const record = async (label: string, extra: Record<string, unknown> = {}) => {
    await spacerIntoView(page);
    const r = await read(page);
    const drawn = await drawnCaret(page, r);
    const row = { repeat: testInfo.repeatEachIndex, label, ...extra, ...r, ...drawn };
    rows.push(row);
    console.log("RP18-OBS " + JSON.stringify(row));
  };
  /** A sample right after the move, one after the pages settle, one after the editor writes its selection again (blur, view.focus()). */
  const triple = async (label: string, extra: Record<string, unknown> = {}) => {
    await record(`${label} / at once`, extra);
    await settle(page);
    await record(`${label} / settled`);
    await editor.evaluate((el: any) => {
      el.blur();
      el.editor.view.focus();
    });
    await settle(page);
    await record(`${label} / blur + view.focus()`);
  };
  const caretAt = async (pos: number) => {
    await select(editor, pos);
    await settle(page);
  };

  // Controls: carets set by the editor itself.
  await caretAt(P - 6);
  await record("control: editor caret at P-6");
  await caretAt(P - 1);
  await triple("control: editor caret at P-1");
  await caretAt(P);
  await triple("control: editor caret at P");

  // Step 1, by key. Bare End on macOS Chromium is scrollToEndOfDocument (no caret move);
  // Cmd+Right (moveToRightEndOfLine) is the Mac's line-end key.
  await caretAt(P - 6);
  await page.keyboard.press("End");
  const endMoved = await headLeaves(page, P - 6, 800);
  await record("End from P-6", { moved: endMoved });

  await caretAt(P - 6);
  await trailStart(page);
  await page.keyboard.press("Meta+ArrowRight");
  const cmdMoved = await headLeaves(page, P - 6);
  await triple("Cmd+Right from P-6", { moved: cmdMoved, trail: await trailRead(page) });

  // Step 2: line end, then Right Arrow (and Right from P-1, Left from P).
  await caretAt(P - 6);
  await page.keyboard.press("Meta+ArrowRight");
  await headLeaves(page, P - 6);
  await settle(page);
  const afterLineEnd = await editor.evaluate((el: any) => el.editor.state.selection.head as number);
  await trailStart(page);
  await page.keyboard.press("ArrowRight");
  const rightMoved = await headLeaves(page, afterLineEnd);
  await triple("Cmd+Right then Right", { from: afterLineEnd, moved: rightMoved, trail: await trailRead(page) });

  await caretAt(P - 1);
  await trailStart(page);
  await page.keyboard.press("ArrowRight");
  const fromPm1 = await headLeaves(page, P - 1);
  await triple("Right from P-1", { moved: fromPm1, trail: await trailRead(page) });

  await caretAt(P);
  await trailStart(page);
  await page.keyboard.press("ArrowLeft");
  const fromP = await headLeaves(page, P);
  await triple("Left from P", { moved: fromP, trail: await trailRead(page) });

  // Step 1 and 3, by click: page 1's bottom margin (above data-split) at three heights and three x
  // values (clickSpacer ignores x), and a click right of the last line's text (what a person tries).
  for (const dy of [-60, -20, -2]) {
    for (const fx of [0.1, 0.5, 0.95]) {
      await caretAt(P + 10);
      await spacerIntoView(page);
      const spacer = editor.locator(SPACER).first();
      const box = (await spacer.boundingBox())!;
      const height = parseFloat((await spacer.getAttribute("style"))!.match(/height:\s*([\d.]+)px/)![1]);
      const scale = box.height / height;
      const split = Number(await spacer.getAttribute("data-split"));
      await page.mouse.click(box.x + box.width * fx, box.y + (split + dy) * scale);
      const moved = await headLeaves(page, P + 10);
      await triple(`click bottom margin, split${dy}, x ${fx}`, { moved });
    }
  }
  await caretAt(P + 10);
  await spacerIntoView(page);
  const target = await editor.evaluate((el: any, s: string) => {
    const spacer = el.querySelector(s) as HTMLElement;
    const text = spacer.previousSibling as Text;
    const r = document.createRange();
    r.setStart(text, Math.max(0, text.data.length - 2));
    r.setEnd(text, text.data.length - 1);
    const line = r.getBoundingClientRect();
    const p = (spacer.parentNode as HTMLElement).getBoundingClientRect();
    return { x: p.right - 3, y: (line.top + line.bottom) / 2, textRight: line.right };
  }, SPACER);
  await trailStart(page);
  await page.mouse.click(target.x, target.y);
  const clicked = await headLeaves(page, P + 10);
  await triple("click right of page 1's last line", { moved: clicked, textRight: target.textRight, clickX: target.x, trail: await trailRead(page) });

  // Control: the ordinary soft wrap between page 1's last two lines (W = start of the last line).
  const wrap = await editor.evaluate((el: any, P: number) => {
    const view = el.editor.view;
    const last = view.coordsAtPos(P - 2, 1).top;
    let W = P - 2;
    while (W > 1 && view.coordsAtPos(W - 1, 1).top >= last - 2) W--;
    return { W, lastLineTop: last, prevLineTop: view.coordsAtPos(W - 1, -1).top, charBeforeW: JSON.stringify(el.editor.state.doc.textBetween(W - 1, W)) };
  }, P);
  const atWrap = async (label: string, extra: Record<string, unknown>) => {
    const tops = await editor.evaluate((el: any, W: number) => {
      const v = el.editor.view;
      return { prevLineTop: v.coordsAtPos(W - 1, -1).top, lastLineTop: v.coordsAtPos(W, 1).top };
    }, wrap.W);
    await record(label, { ...extra, W: wrap.W, charBeforeW: wrap.charBeforeW, headMinusW: await editor.evaluate((el: any) => el.editor.state.selection.head as number) - wrap.W, ...tops });
  };
  await caretAt(wrap.W - 10);
  await page.keyboard.press("Meta+ArrowRight");
  await atWrap("control wrap: Cmd+Right on the line above", { moved: await headLeaves(page, wrap.W - 10) });
  await caretAt(wrap.W - 1);
  await page.keyboard.press("ArrowRight");
  await atWrap("control wrap: Right from W-1", { moved: await headLeaves(page, wrap.W - 1) });
  await caretAt(P + 10);
  await spacerIntoView(page);
  const prevLine = await editor.evaluate((el: any, [W, P]: number[]) => {
    const view = el.editor.view;
    const c = view.coordsAtPos(W - 2, 1);
    const pr = view.domAtPos(P - 2, 1).node.parentElement.closest("p").getBoundingClientRect();
    return { x: pr.right - 3, y: (c.top + c.bottom) / 2 };
  }, [wrap.W, P]);
  await page.mouse.click(prevLine.x, prevLine.y);
  await atWrap("control wrap: click right of the line above", { moved: await headLeaves(page, P + 10) });

  const file = testInfo.outputPath(`observations-${testInfo.repeatEachIndex}.json`);
  writeFileSync(file, JSON.stringify({ fixture, rows }, null, 2));
  await testInfo.attach("observations.json", { path: file, contentType: "application/json" });
  expect(rows.length, "every sample was taken").toBeGreaterThan(40);
});
