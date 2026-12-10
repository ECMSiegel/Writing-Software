import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { dense, para, settle } from "./pages-helpers";
import { clipboardOf, docJson, selectRange, splitDocSetup } from "./rp-helpers";

// Part RP, card RP-8: a probe, not a feature test. It forces one
// `tr.page-spacer > td[colspan=3]` of 80 px into a table body through the
// pagination plugin's own meta (the path `buildSpacers` draws from), then
// records how the table code behaves around it: (a) row height and columns,
// (b) column resizing, (c) cell selections, (d) Tab, (e) the safety net and
// typing, (f) posAtCoords and clicks, (g) arrows, (h) copy. Each answer is
// attached as JSON and printed on a line starting "RP8-OBS"; the spec asserts
// only that the spacer was drawn and that every probe ran to the end.
// The answers are read in docs/agent-work/2026-12-09-0.6.0/notes/RP-8.md.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();

const ROWS = 30;
const COLS = 3;
/** Row 11 (1-based) holds a cell in column 2 that spans rows 11 and 12. */
const MERGED_ROW = 10;

const cell = (text: string, attrs?: Record<string, unknown>) => ({
  type: "tableCell",
  ...(attrs ? { attrs } : {}),
  content: [para(text)],
});
function probeTable() {
  const rows = [];
  for (let r = 0; r < ROWS; r++) {
    const cells = [];
    for (let c = 0; c < COLS; c++) {
      if (r === MERGED_ROW + 1 && c === 1) continue; // covered by the merged cell above
      if (r === MERGED_ROW && c === 1) cells.push(cell(`r${r + 1}c${c + 1} merged`, { rowspan: 2 }));
      else cells.push(cell(`r${r + 1}c${c + 1}`));
    }
    rows.push({ type: "tableRow", content: cells });
  }
  return { type: "table", content: rows };
}

/** RP-9's planned rules (card RP-9, Files): the spacer row is a table row and its cell has no border or padding. */
const RP9_CSS = ".is-paged tr.page-spacer { display: table-row; } .is-paged tr.page-spacer > td { padding: 0; border: 0; }";

/** Installs page-side helpers on `window.__rp8` and a transaction log. */
async function install(page: Page) {
  await editorOf(page).evaluate((el: any) => {
    const w = window as any;
    const view = () => el.editor.view;
    const tablePos = () => {
      let at = -1;
      view().state.doc.descendants((n: any, p: number) => {
        if (at >= 0) return false;
        if (n.type.name === "table") {
          at = p;
          return false;
        }
        return true;
      });
      return at;
    };
    const rowPos = (row: number) => {
      const doc = view().state.doc;
      const t = tablePos();
      const table = doc.nodeAt(t);
      let pos = t + 1;
      for (let i = 0; i < row; i++) pos += table.child(i).nodeSize;
      return pos;
    };
    const cellPos = (row: number, index: number) => {
      const doc = view().state.doc;
      const r = rowPos(row);
      const rowNode = doc.nodeAt(r);
      let pos = r + 1;
      for (let i = 0; i < index; i++) pos += rowNode.child(i).nodeSize;
      return pos;
    };
    /** Text position at the start or end of the first paragraph of a cell. */
    const textPos = (row: number, index: number, end: boolean) => {
      const doc = view().state.doc;
      const c = cellPos(row, index);
      const p = doc.nodeAt(c).child(0);
      return c + 2 + (end ? p.content.size : 0);
    };
    /** Where a document position is, in table terms (row and cell are 1-based; cell is the cell's index in its row). */
    const where = (pos: number) => {
      const doc = view().state.doc;
      const $p = doc.resolve(pos);
      let td = -1;
      for (let d = $p.depth; d > 0; d--)
        if ($p.node(d).type.name === "table") {
          td = d;
          break;
        }
      const base: any = { pos, depth: $p.depth, parent: $p.parent.type.name };
      if (td < 0) return { ...base, inTable: false };
      base.inTable = true;
      base.row = $p.index(td) + 1;
      if ($p.depth > td) base.cell = $p.index(td + 1) + 1;
      if ($p.depth > td + 1) base.cellText = $p.node(td + 2).textContent;
      if ($p.parent.inlineContent) {
        base.atStart = $p.parentOffset === 0;
        base.atEnd = $p.parentOffset === $p.parent.content.size;
      }
      return base;
    };
    const selection = () => {
      const s = view().state.selection;
      const json = s.toJSON();
      const out: any = { type: json.type, anchor: json.anchor, head: json.head };
      if (json.type === "cell") {
        out.anchorCell = where(s.$anchorCell.pos + 1);
        out.headCell = where(s.$headCell.pos + 1);
      } else {
        out.from = where(s.from);
        out.to = where(s.to);
      }
      return out;
    };
    const plugin = () => view().state.plugins.find((p: any) => String(p.key).startsWith("pagination$"));
    /** Forces the row spacer before model row `row` (0-based), keeping the plugin's own boundaries (none of which has `row`). */
    const inject = (row: number, height = 80) => {
      const pl = plugin();
      const st = pl.getState(view().state);
      const pos = rowPos(row);
      const forced = { pos, height, split: height / 2, nested: true, row: { columns: 3 } };
      const boundaries = [...st.boundaries.filter((b: any) => !b.row), forced].sort((a: any, b: any) => a.pos - b.pos);
      view().dispatch(view().state.tr.setMeta(pl.key, { boundaries, pageCount: st.pageCount }).setMeta("addToHistory", false));
      return pos;
    };
    /** Takes the forced row spacer away again (the plugin's own boundaries stay). */
    const clear = () => {
      const pl = plugin();
      const st = pl.getState(view().state);
      const boundaries = st.boundaries.filter((b: any) => !b.row);
      view().dispatch(view().state.tr.setMeta(pl.key, { boundaries, pageCount: st.pageCount }).setMeta("addToHistory", false));
    };
    const spacer = () => el.querySelector("tbody > tr.page-spacer") as HTMLElement | null;
    /** The forced spacer is drawn, is a child of tbody, and the element after it is model row `row`. */
    const present = (row: number) => {
      const s = spacer();
      if (!s) return false;
      return s.parentElement?.tagName === "TBODY" && s.nextElementSibling === view().nodeDOM(rowPos(row));
    };
    const rowEls = () =>
      [...(el.querySelector("tbody") as HTMLElement).children].filter((r) => !r.classList.contains("page-spacer")) as HTMLElement[];
    const rect = (e: Element) => {
      const r = e.getBoundingClientRect();
      const n = (x: number) => Math.round(x * 10) / 10;
      return { left: n(r.left), top: n(r.top), width: n(r.width), height: n(r.height), right: n(r.right), bottom: n(r.bottom) };
    };
    const tx: any[] = [];
    el.editor.on("transaction", ({ transaction, appendedTransactions }: any) => {
      const metas = (t: any) => Object.keys(t.meta ?? {});
      tx.push({
        docChanged: transaction.docChanged,
        steps: transaction.steps.length,
        metas: metas(transaction),
        appended: (appendedTransactions ?? []).map((t: any) => ({ docChanged: t.docChanged, metas: metas(t) })),
      });
    });
    w.__rp8 = { view, tablePos, rowPos, cellPos, textPos, where, selection, inject, clear, spacer, present, rowEls, rect, tx };
  });
}

type Obs = Record<string, unknown>;

/** Runs one probe; a throw is recorded as the answer's error instead of ending the test. */
async function probe(obs: Obs, name: string, run: () => Promise<unknown>) {
  try {
    obs[name] = await run();
  } catch (error) {
    obs[name] = { error: String(error).slice(0, 600) };
  }
}

async function report(testInfo: TestInfo, title: string, obs: Obs) {
  const body = JSON.stringify(obs, null, 1);
  await testInfo.attach(title, { body, contentType: "application/json" });
  console.log(`RP8-OBS ${title} ${JSON.stringify(obs)}`);
}

const page8 = (page: Page) => ({
  eval: <T>(fn: (rp: any, arg: any) => T, arg?: unknown) =>
    page.evaluate(([src, a]) => new Function("rp", "arg", `return (${src})(rp, arg);`)((window as any).__rp8, a), [fn.toString(), arg] as const) as Promise<T>,
});

async function setup(page: Page, errors: string[]) {
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  await splitDocSetup(page, [para("Before the table."), ...dense(2), probeTable(), ...dense(2)]);
  await install(page);
}

/** Injects the spacer before model row `row` and waits until it is drawn there. */
async function inject(page: Page, row: number) {
  const rp = page8(page);
  await rp.eval((r, at) => r.inject(at), row);
  await expect.poll(() => rp.eval((r, at) => r.present(at), row)).toBe(true);
  await rp.eval((r) => r.spacer().scrollIntoView({ block: "center" }));
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
}

/** Geometry around the spacer (or, with no spacer, around the same row edge). */
const geometry = (page: Page, row: number) =>
  page8(page).eval((r, at) => {
    const rows = r.rowEls();
    const s = r.spacer();
    const td = s?.firstElementChild as HTMLElement | null;
    const paper = document.querySelector(".editor-paper") as HTMLElement;
    const cs = (e: Element) => getComputedStyle(e);
    const cellsOf = (i: number) =>
      [...rows[i].children].map((c: any) => ({ text: c.textContent, rowSpan: c.rowSpan, ...r.rect(c) }));
    return {
      paperZoom: parseFloat(cs(paper).zoom) || 1,
      tableWidth: r.rect(rows[0].closest("table")).width,
      colgroup: [...(rows[0].closest("table").querySelectorAll("colgroup > col") as any)].map((c: any) => c.style.width || null),
      columns: [...rows[0].children].map((c: any) => ({ left: r.rect(c).left, width: r.rect(c).width })),
      spacer: s
        ? {
            display: cs(s).display,
            rect: r.rect(s),
            td: td ? { display: cs(td).display, colSpan: (td as any).colSpan, padding: cs(td).paddingTop, border: cs(td).borderTopWidth, rect: r.rect(td) } : null,
          }
        : null,
      gapBetweenRows: Math.round((r.rect(rows[at]).top - r.rect(rows[at - 1]).bottom) * 10) / 10,
      rows: [at - 1, at, at + 1].map((i) => ({ row: i + 1, cells: cellsOf(i) })),
    };
  }, row);

async function shot(page: Page, testInfo: TestInfo, name: string) {
  const box = await page8(page).eval((r) => {
    const s = r.spacer() as HTMLElement | null;
    const t = (s ?? r.rowEls()[0]).closest("table")!.getBoundingClientRect();
    const y = s ? s.getBoundingClientRect().top : t.top;
    return { x: Math.max(0, t.left - 20), y: Math.max(0, y - 120), width: t.width + 40, height: 320 };
  });
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), clip: box });
}

/** Viewport point of a part of a model cell or of the spacer. */
const point = (page: Page, target: { row: number; cell: number } | "spacer", fx: number, fy: number) =>
  page8(page).eval(
    (r, a) => {
      const e = a.target === "spacer" ? r.spacer() : r.view().nodeDOM(r.cellPos(a.target.row, a.target.cell));
      const b = e.getBoundingClientRect();
      return { x: b.left + b.width * a.fx, y: b.top + b.height * a.fy };
    },
    { target, fx, fy },
  );

const sel = (page: Page) => page8(page).eval((r) => r.selection());
const txCount = (page: Page) => page8(page).eval((r) => r.tx.length);
const txSince = (page: Page, from: number) => page8(page).eval((r, f) => r.tx.slice(f), from);
const spacerThere = (page: Page, row: number) => page8(page).eval((r, at) => r.present(at), row);

/** The document with every `colwidth` removed, as a string. */
const withoutWidths = (doc: unknown) =>
  JSON.stringify(doc, (key, value) => (key === "colwidth" ? undefined : value));

test.describe("RP-8 probe: a spacer row inside a table body", () => {
  test.use({ viewport: { width: 1240, height: 840 } });

  test("(a) the spacer row's height and the columns, with today's CSS and with RP-9's rules", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    await setup(page, errors);
    const obs: Obs = {};
    const doc0 = await docJson(page);
    for (const [label, row] of [["clear (before row 20)", 19], ["crossing the merged cell (before row 12)", MERGED_ROW + 1]] as const) {
      const out: Obs = {};
      await probe(out, "noSpacer", () => geometry(page, row));
      await inject(page, row);
      await probe(out, "todayCss", () => geometry(page, row));
      await shot(page, testInfo, `a-${row + 1}-today`);
      const style = await page.addStyleTag({ content: RP9_CSS });
      await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
      await probe(out, "rp9Css", () => geometry(page, row));
      await shot(page, testInfo, `a-${row + 1}-rp9css`);
      await style.evaluate((n) => n.remove());
      out.spacerStillThere = await spacerThere(page, row);
      obs[label] = out;
    }
    obs.docUnchanged = JSON.stringify(await docJson(page)) === JSON.stringify(doc0);
    obs.errors = errors;
    await report(testInfo, "a", obs);
    expect(obs.docUnchanged).toBe(true);
  });

  for (const [label, row] of [["clear: spacer before row 20", 19], ["crossing: spacer before row 12, inside the merged cell", MERGED_ROW + 1]] as const) {
    test(`(b)-(h) with RP-9's rules, ${label}`, async ({ page }, testInfo) => {
      test.setTimeout(240_000);
      const errors: string[] = [];
      await setup(page, errors);
      await page.addStyleTag({ content: RP9_CSS });
      const rp = page8(page);
      const obs: Obs = { spacerBeforeRow: row + 1 };
      const doc0 = await docJson(page);

      // (b) Column resizing: drag the border between columns 1 and 2 on the row above the spacer.
      await probe(obs, "b_resize", async () => {
        await inject(page, row);
        const above = await rp.eval((r, at) => r.rect(r.view().nodeDOM(r.cellPos(at - 1, 0))), row);
        const y = above.top + above.height / 2;
        await page.mouse.move(above.right - 2, y);
        const handle = await rp.eval(() => ({
          handles: document.querySelectorAll(".column-resize-handle").length,
          cursor: document.querySelector(".ProseMirror")!.classList.contains("resize-cursor"),
        }));
        const t0 = await txCount(page);
        await page.mouse.down();
        await page.mouse.move(above.right + 30, y, { steps: 4 });
        await page.mouse.move(above.right + 60, y, { steps: 4 });
        const during = { spacer: await spacerThere(page, row), colgroup: await rp.eval((r) => [...r.spacer().closest("table").querySelectorAll("colgroup > col")].map((c: any) => c.style.width || null)) };
        await page.mouse.up();
        const afterUp = { spacer: await spacerThere(page, row) };
        const doc1 = await docJson(page);
        const widths = await rp.eval((r) => {
          const out: any[] = [];
          r.view().state.doc.descendants((n: any) => {
            if (n.type.name === "tableCell" || n.type.name === "tableHeader") out.push(n.attrs.colwidth);
            return n.type.name !== "paragraph";
          });
          return out;
        });
        await settle(page);
        return {
          handleOnHover: handle,
          during,
          afterUp,
          spacerAfterSettle: await spacerThere(page, row),
          colwidthChanged: JSON.stringify(doc1) !== JSON.stringify(doc0),
          firstCellWidths: widths.slice(0, 4),
          docOtherwiseEqual: withoutWidths(doc1) === withoutWidths(doc0),
          transactions: await txSince(page, t0),
        };
      });
      // The resize left widths on the cells: undo it so the later probes see the starting document.
      await editorOf(page).evaluate((el: any) => el.editor.commands.undo());
      await settle(page);
      obs.b_undoRestored = JSON.stringify(await docJson(page)) === JSON.stringify(doc0);

      // (b2) Hovering the spacer cell's edges and an inner column border inside the spacer row.
      await probe(obs, "b2_hoverSpacer", async () => {
        await inject(page, row);
        const s = await rp.eval((r) => r.rect(r.spacer().firstElementChild));
        const col = await rp.eval((r, at) => r.rect(r.view().nodeDOM(r.cellPos(at - 1, 0))), row);
        const out: Obs = {};
        for (const [name, x] of [["leftEdge", s.left + 2], ["innerBorder", col.right - 1], ["rightEdge", s.right - 2]] as const) {
          await page.mouse.move(x, s.top + s.height / 2);
          out[name] = await rp.eval(() => ({
            handles: document.querySelectorAll(".column-resize-handle").length,
            cursor: document.querySelector(".ProseMirror")!.classList.contains("resize-cursor"),
          }));
        }
        await page.mouse.move(5, 5);
        return out;
      });

      // (c) Cell selections across the spacer.
      await probe(obs, "c_cellSelection", async () => {
        const out: Obs = {};
        await rp.eval((r) => r.clear());
        await expect.poll(() => rp.eval((r) => !!r.spacer())).toBe(false);
        const control = await rp.eval((r, at) => {
          const Sel = Object.getPrototypeOf(r.view().state.selection.constructor);
          const s = Sel.fromJSON(r.view().state.doc, { type: "cell", anchor: r.cellPos(at - 2, 0), head: r.cellPos(at + 2, 1) });
          r.view().dispatch(r.view().state.tr.setSelection(s));
          return { selectedCells: document.querySelectorAll(".ProseMirror .selectedCell").length };
        }, row);
        out.controlNoSpacer = control;
        await selectRange(page, await rp.eval((r, at) => r.textPos(at - 2, 0, false), row));
        await inject(page, row);
        let t0 = await txCount(page);
        const from = await point(page, { row: row - 2, cell: 0 }, 0.5, 0.5);
        const to = await point(page, { row: row + 2, cell: 1 }, 0.5, 0.5);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(from.x, (from.y + to.y) / 2, { steps: 6 });
        await page.mouse.move(to.x, to.y, { steps: 6 });
        await page.mouse.up();
        out.mouseDrag = {
          selection: await sel(page),
          selectedCells: await rp.eval(() => document.querySelectorAll(".ProseMirror .selectedCell").length),
          spacerCellSelected: await rp.eval((r) => r.spacer().firstElementChild.classList.contains("selectedCell")),
          spacer: await spacerThere(page, row),
          transactions: await txSince(page, t0),
        };
        await shot(page, testInfo, `c-${row + 1}-drag`);
        await inject(page, row);
        t0 = await txCount(page);
        out.fromJson = await rp.eval((r, at) => {
          const Sel = Object.getPrototypeOf(r.view().state.selection.constructor);
          const s = Sel.fromJSON(r.view().state.doc, { type: "cell", anchor: r.cellPos(at - 2, 0), head: r.cellPos(at + 2, 1) });
          r.view().dispatch(r.view().state.tr.setSelection(s));
          return { selectedCells: document.querySelectorAll(".ProseMirror .selectedCell").length };
        }, row);
        (out.fromJson as Obs).transactions = await txSince(page, t0);
        // A drag that starts on the spacer itself.
        await selectRange(page, await rp.eval((r, at) => r.textPos(at - 2, 0, false), row));
        await inject(page, row);
        t0 = await txCount(page);
        const mid = await point(page, "spacer", 0.3, 0.7);
        await page.mouse.move(mid.x, mid.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 8 });
        await page.mouse.up();
        out.dragFromSpacer = {
          selection: await sel(page),
          selectedCells: await rp.eval(() => document.querySelectorAll(".ProseMirror .selectedCell").length),
          transactions: await txSince(page, t0),
        };
        // Shift+Down twice from the end of the row above the spacer, with the spacer and (control) without it.
        for (const withSpacer of [true, false]) {
          if (withSpacer) await inject(page, row);
          else {
            await rp.eval((r) => r.clear());
            await expect.poll(() => rp.eval((r) => !!r.spacer())).toBe(false);
          }
          await selectRange(page, await rp.eval((r, at) => r.textPos(at - 1, 0, true), row));
          await page.keyboard.press("Shift+ArrowDown");
          await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
          const first = await sel(page);
          await page.keyboard.press("Shift+ArrowDown");
          await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
          out[withSpacer ? "shiftDown" : "shiftDownControlNoSpacer"] = { first, second: await sel(page), spacer: await spacerThere(page, row) };
        }
        out.docUnchanged = JSON.stringify(await docJson(page)) === JSON.stringify(doc0);
        return out;
      });

      // (d) Tab and Shift+Tab across the spacer.
      await probe(obs, "d_tab", async () => {
        await inject(page, row);
        const lastAbove = (await rp.eval((r, at) => r.view().state.doc.nodeAt(r.rowPos(at - 1)).childCount, row)) - 1;
        await selectRange(page, await rp.eval((r, a) => r.textPos(a.row - 1, a.cell, true), { row, cell: lastAbove }));
        const start = await sel(page);
        await page.keyboard.press("Tab");
        await expect.poll(async () => JSON.stringify((await sel(page)).from)).not.toBe(JSON.stringify(start.from));
        const afterTab = await sel(page);
        await page.keyboard.press("Shift+Tab");
        await expect.poll(async () => JSON.stringify((await sel(page)).from)).not.toBe(JSON.stringify(afterTab.from));
        const afterShiftTab = await sel(page);
        return { start: start.from, afterTab: afterTab.from, afterShiftTab: afterShiftTab.from, spacer: await spacerThere(page, row) };
      });

      // (e) The safety net: no transaction rewrites the table; typing next to the spacer changes only the typed cell.
      await probe(obs, "e_safetyNet", async () => {
        const out: Obs = {};
        const t0 = await txCount(page);
        await inject(page, row);
        out.injectTransactions = await txSince(page, t0);
        out.docAfterInject = JSON.stringify(await docJson(page)) === JSON.stringify(doc0);
        const typeAt = async (name: string, at: { row: number; cell: number; end: boolean }, key: string) => {
          await inject(page, row);
          await selectRange(page, await rp.eval((r, a) => r.textPos(a.row, a.cell, a.end), at));
          const t1 = await txCount(page);
          const cellBefore = await rp.eval((r, a) => r.view().state.doc.nodeAt(r.cellPos(a.row, a.cell)).textContent, at);
          await page.keyboard.type(key);
          await expect.poll(() => rp.eval((r, a) => r.view().state.doc.nodeAt(r.cellPos(a.row, a.cell)).textContent, at)).not.toBe(cellBefore);
          const spacerWhenTyped = await spacerThere(page, row);
          const cellAfter = await rp.eval((r, a) => r.view().state.doc.nodeAt(r.cellPos(a.row, a.cell)).textContent, at);
          const transactions = await txSince(page, t1);
          await page.keyboard.press("Backspace");
          await expect.poll(() => rp.eval((r, a) => r.view().state.doc.nodeAt(r.cellPos(a.row, a.cell)).textContent, at)).toBe(cellBefore);
          out[name] = {
            cellBefore,
            cellAfter,
            spacerWhenTyped,
            transactions,
            docRestored: JSON.stringify(await docJson(page)) === JSON.stringify(doc0),
            repairMeta: JSON.stringify(transactions).includes("personalWordTableRepair"),
          };
        };
        const lastAbove = (await rp.eval((r, at) => r.view().state.doc.nodeAt(r.rowPos(at - 1)).childCount, row)) - 1;
        await typeAt("typeEndOfRowAbove", { row: row - 1, cell: lastAbove, end: true }, "X");
        await typeAt("typeStartOfRowBelow", { row, cell: 0, end: false }, "Y");
        if (row === MERGED_ROW + 1) await typeAt("typeInMergedCell", { row: MERGED_ROW, cell: 1, end: true }, "Z");
        out.docEqualAtEnd = JSON.stringify(await docJson(page)) === JSON.stringify(doc0);
        return out;
      });

      // (f) posAtCoords inside the spacer, and clicks on its upper and lower half.
      await probe(obs, "f_posAtCoords", async () => {
        await inject(page, row);
        const out: Obs = {};
        for (const [name, fx, fy] of [["left-middle", 0.1, 0.5], ["center", 0.5, 0.5], ["right-middle", 0.9, 0.5], ["center-top", 0.5, 0.06], ["center-bottom", 0.5, 0.94]] as const) {
          const p = await point(page, "spacer", fx, fy);
          out[name] = await rp.eval((r, q) => {
            const found = r.view().posAtCoords({ left: q.x, top: q.y });
            if (!found) return null;
            return { pos: found.pos, inside: found.inside, at: r.where(found.pos) };
          }, p);
        }
        for (const [name, fy] of [["clickUpperHalf", 0.25], ["clickLowerHalf", 0.75]] as const) {
          await inject(page, row);
          const p = await point(page, "spacer", 0.5, fy);
          const t0 = await txCount(page);
          await page.mouse.click(p.x, p.y);
          await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
          out[name] = { selection: await sel(page), transactions: await txSince(page, t0) };
        }
        return out;
      });

      // (g) Arrows from the last character of the row above and the first character of the row below.
      await probe(obs, "g_arrows", async () => {
        const out: Obs = {};
        const lastAbove = (await rp.eval((r, at) => r.view().state.doc.nodeAt(r.rowPos(at - 1)).childCount, row)) - 1;
        const press = async (name: string, at: { row: number; cell: number; end: boolean }, key: string) => {
          await inject(page, row);
          await selectRange(page, await rp.eval((r, a) => r.textPos(a.row, a.cell, a.end), at));
          const start = await sel(page);
          await page.keyboard.press(key);
          let moved = true;
          try {
            await expect.poll(async () => (await sel(page)).anchor, { timeout: 3000 }).not.toBe(start.anchor);
          } catch {
            moved = false;
          }
          out[name] = { start: start.from, end: (await sel(page)).from, moved, spacer: await spacerThere(page, row) };
        };
        await press("rightFromEndOfRowAbove", { row: row - 1, cell: lastAbove, end: true }, "ArrowRight");
        await press("leftFromStartOfRowBelow", { row, cell: 0, end: false }, "ArrowLeft");
        await press("downFromRowAboveCol1", { row: row - 1, cell: 0, end: true }, "ArrowDown");
        await press("upFromRowBelowCol1", { row, cell: 0, end: false }, "ArrowUp");
        return out;
      });

      // (h) Copy of selected rows: the clipboard holds the rows and no spacer.
      await probe(obs, "h_copy", async () => {
        await inject(page, row);
        await rp.eval((r, at) => {
          const Sel = Object.getPrototypeOf(r.view().state.selection.constructor);
          const s = Sel.fromJSON(r.view().state.doc, { type: "cell", anchor: r.cellPos(at - 2, 0), head: r.cellPos(at + 1, 1) });
          r.view().dispatch(r.view().state.tr.setSelection(s));
        }, row);
        const clip = await clipboardOf(page);
        // The real copy event through the keyboard, read by a listener after ProseMirror's handler.
        await editorOf(page).evaluate(() => {
          (window as any).__rp8copy = null;
          window.addEventListener("copy", (e: ClipboardEvent) => {
            (window as any).__rp8copy = { html: e.clipboardData?.getData("text/html") ?? "", text: e.clipboardData?.getData("text/plain") ?? "" };
          }, { once: true });
        });
        await page.keyboard.press("ControlOrMeta+c");
        const event = await page.evaluate(() => (window as any).__rp8copy);
        const facts = (html: string) => ({
          rows: (html.match(/<tr[\s>]/g) ?? []).length,
          hasSpacer: html.includes("page-spacer"),
          hasColspan3: /colspan="3"/.test(html),
        });
        return {
          selection: await sel(page),
          serialize: { ...facts(clip.html), text: clip.text.replace(/\s+/g, " ").slice(0, 200) },
          copyEvent: event ? { ...facts(event.html), text: String(event.text).replace(/\s+/g, " ").slice(0, 200) } : null,
          spacer: await spacerThere(page, row),
        };
      });

      obs.docEqualAtEnd = JSON.stringify(await docJson(page)) === JSON.stringify(doc0);
      obs.errors = errors;
      await report(testInfo, `b-h row ${row + 1}`, obs);
      for (const key of ["b_resize", "b2_hoverSpacer", "c_cellSelection", "d_tab", "e_safetyNet", "f_posAtCoords", "g_arrows", "h_copy"]) {
        expect(obs[key], `probe ${key} recorded`).toBeTruthy();
      }
    });
  }
});
