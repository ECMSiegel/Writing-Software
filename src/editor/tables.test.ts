import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import { writeFileSync } from "node:fs";
import { Editor, type JSONContent } from "@tiptap/core";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { Slice, Fragment, type Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { dropPoint, ReplaceStep } from "@tiptap/pm/transform";
import { documentExtensions } from "./extensions";
import { emptyReport, setPasteReporter, type PasteReport } from "./pasteReport";
import * as tables from "./tables";

const cell = (text: string, attrs: Record<string, unknown> = {}, type = "tableCell"): JSONContent => ({
  type,
  attrs,
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });
const docOf = (...rows: JSONContent[]): JSONContent => ({
  type: "doc",
  content: [{ type: "table", content: rows }],
});
const make = (content: JSONContent) => {
  const editor = new Editor({ element: null, extensions: documentExtensions(), content });
  // A headless editor runs no plugins and never emits "create". Give it what a mounted editor has: the plugins
  // (history, the table library's fixTables, the safety net) and the create event (repair of loaded content).
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  editor.emit("create", { editor });
  return editor;
};
type Json = { type?: string; attrs?: Record<string, unknown>; content?: Json[] };
const rowsOf = (editor: Editor): Json[] => (editor.getJSON() as Json).content![0].content!;

describe("table cell attributes", () => {
  it("keeps colspan, rowspan and colwidth through the document JSON", () => {
    const editor = make(
      docOf(
        row(cell("Wide", { colspan: 2, colwidth: [120, 80] }, "tableHeader")),
        row(cell("a", { rowspan: 2 }), cell("b")),
        row(cell("c")),
      ),
    );
    const rows = rowsOf(editor);
    expect(rows[0].content![0].attrs).toMatchObject({ colspan: 2, rowspan: 1, colwidth: [120, 80] });
    expect(rows[1].content![0].attrs).toMatchObject({ colspan: 1, rowspan: 2, colwidth: null });
    editor.destroy();
  });

  it("writes spans and widths to the cell's HTML and reads them back, clamped to 1-50", () => {
    const editor = make(docOf(row(cell("x", { colspan: 2, colwidth: [100, 60] })), row(cell("a"), cell("b"))));
    const type = editor.schema.nodes.tableCell;
    const node = editor.state.doc.firstChild!.firstChild!.firstChild!;
    const [, attrs] = type.spec.toDOM!(node) as [string, Record<string, unknown>, number];
    expect(attrs).toMatchObject({ colspan: 2, "data-colwidth": "100,60" });
    expect(attrs).not.toHaveProperty("rowspan");
    const read = (html: Record<string, string>) =>
      type.spec.parseDOM![0].getAttrs!({ getAttribute: (name: string) => html[name] ?? null } as unknown as HTMLElement);
    expect(read({ colspan: "2", "data-colwidth": "100,60" })).toMatchObject({ colspan: 2, colwidth: [100, 60] });
    expect(read({ colspan: "99", rowspan: "x" })).toMatchObject({ colspan: 50, rowspan: 1 });
    expect((read({ colspan: "99" }) as { colwidth?: unknown }).colwidth ?? null).toBeNull();
    editor.destroy();
  }, 60_000);
});

describe("merge and split commands", () => {
  it("merges a selected block of cells into one spanning cell and splits it again", () => {
    const editor = make(docOf(row(cell("a"), cell("b")), row(cell("c"), cell("d"))));
    const positions: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "tableCell") positions.push(pos);
    });
    expect(editor.can().mergeCells()).toBe(false);
    editor.view.dispatch(
      editor.state.tr.setSelection(CellSelection.create(editor.state.doc, positions[0], positions[1])),
    );
    expect(editor.can().mergeCells()).toBe(true);
    expect(editor.commands.mergeCells()).toBe(true);
    let rows = rowsOf(editor);
    expect(rows[0].content).toHaveLength(1);
    expect(rows[0].content![0].attrs).toMatchObject({ colspan: 2, rowspan: 1 });
    expect(rows[1].content).toHaveLength(2);

    editor.commands.setTextSelection(3);
    expect(editor.can().splitCell()).toBe(true);
    expect(editor.commands.splitCell()).toBe(true);
    rows = rowsOf(editor);
    expect(rows[0].content).toHaveLength(2);
    expect(rows[0].content![0].attrs).toMatchObject({ colspan: 1 });
    editor.destroy();
  }, 60_000);
});

/**
 * Independent JSON mirror of the table rules in src-tauri/src/store.rs (validate_node): what the native save
 * refuses. Kept separate from tableIsValid in tables.ts on purpose, so each checks the other.
 */
function rustProblem(node: Json, insideTable = false): string | null {
  const kids = node.content ?? [];
  // store.rs `inside_table`: a table anywhere inside another table is refused ("Tables cannot be nested").
  if (node.type === "table" && insideTable) return "nested";
  if (["table", "tableRow", "tableCell", "tableHeader"].includes(node.type ?? "") && kids.length === 0) return "empty";
  if (node.type === "tableCell" || node.type === "tableHeader") {
    const span = (v: unknown) => (v == null ? 1 : typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 50 ? v : null);
    if (span(node.attrs?.colspan) == null || span(node.attrs?.rowspan) == null) return "span";
    const w = node.attrs?.colwidth;
    const widthOk =
      w == null ||
      (Array.isArray(w) && w.length <= 50 && [...w].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100000));
    if (!widthOk) return "width";
  }
  if (node.type === "table") {
    const taken: boolean[][] = kids.map(() => []);
    let columns = 0;
    for (let r = 0; r < kids.length; r++) {
      let col = 0;
      for (const c of kids[r].content ?? []) {
        const colspan = (c.attrs?.colspan as number | undefined) ?? 1;
        const rowspan = (c.attrs?.rowspan as number | undefined) ?? 1;
        if (!(colspan >= 1 && colspan <= 50 && rowspan >= 1 && rowspan <= 50)) return "span";
        while (taken[r][col]) col++;
        if (r + rowspan > kids.length) return "ragged";
        for (let rr = r; rr < r + rowspan; rr++)
          for (let cc = col; cc < col + colspan; cc++) {
            if (taken[rr][cc]) return "ragged";
            taken[rr][cc] = true;
          }
        col += colspan;
        columns = Math.max(columns, col);
      }
    }
    for (const t of taken) {
      if (t.length !== columns) return "ragged";
      for (let i = 0; i < columns; i++) if (!t[i]) return "ragged";
    }
  }
  for (const k of kids) {
    const p = rustProblem(k, insideTable || node.type === "table");
    if (p) return p;
  }
  return null;
}
const rectangleProblem = (json: Json) => rustProblem(json);

describe("merging never leaves a table the native save refuses", () => {
  const grid = (rowCount: number, colCount: number) =>
    docOf(
      ...Array.from({ length: rowCount }, (_, r) =>
        row(...Array.from({ length: colCount }, (_, c) => cell(`${r}${c}`))),
      ),
    );
  const mergeRect = (editor: Editor, from: number, to: number) => {
    const positions: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "tableCell") positions.push(pos);
    });
    editor.view.dispatch(
      editor.state.tr.setSelection(CellSelection.create(editor.state.doc, positions[from], positions[to])),
    );
  };

  it.each([
    ["2x2 merge all", 2, 2, 0, 3],
    ["whole column of a one-column table", 2, 1, 0, 1],
    ["two full rows of three", 3, 2, 0, 3],
  ])("%s", (_name, rowCount, colCount, from, to) => {
    const editor = make(grid(rowCount, colCount));
    mergeRect(editor, from, to);
    expect(editor.can().mergeCells()).toBe(true);
    expect(editor.commands.mergeCells()).toBe(true);
    const json = editor.getJSON() as Json;
    expect(rectangleProblem(json)).toBeNull();
    expect(rowsOf(editor).length).toBeLessThanOrEqual(rowCount);
    expect(rowsOf(editor).every((r) => r.content!.length > 0)).toBe(true);
    editor.destroy();
  });

  it("two full rows of a 3x2 table keep the third row and shorten the rowspan", () => {
    const editor = make(grid(3, 2));
    mergeRect(editor, 0, 3);
    editor.commands.mergeCells();
    const rows = rowsOf(editor);
    expect(rows).toHaveLength(2);
    expect(rows[0].content![0].attrs).toMatchObject({ colspan: 2, rowspan: 1 });
    expect(rows[1].content).toHaveLength(2);
    editor.destroy();
  });

  it("refuses a merge whose result would have a span over 50", () => {
    const editor = make(grid(60, 2));
    mergeRect(editor, 0, 118);
    expect(editor.can().mergeCells()).toBe(false);
    const before = JSON.stringify(editor.getJSON());
    expect(editor.commands.mergeCells()).toBe(false);
    expect(JSON.stringify(editor.getJSON())).toBe(before);
    editor.destroy();
    const ok = make(grid(60, 2));
    mergeRect(ok, 0, 98);
    expect(ok.can().mergeCells()).toBe(true);
    ok.commands.mergeCells();
    expect(rectangleProblem(ok.getJSON() as Json)).toBeNull();
    ok.destroy();
  });
});

// ---------------------------------------------------------------------------------------------
// Second review (T375): every way the editor could still make a table the native save refuses.
// ---------------------------------------------------------------------------------------------

const cellPositions = (editor: Editor) => {
  const positions: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "tableCell" || node.type.name === "tableHeader") positions.push(pos);
  });
  return positions;
};
const caretInCell = (editor: Editor, index: number) =>
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(cellPositions(editor)[index] + 1))),
  );
const selectCells = (editor: Editor, from: number, to: number) => {
  const positions = cellPositions(editor);
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, positions[from], positions[to])));
};
const grid = (rowCount: number, colCount: number) =>
  docOf(...Array.from({ length: rowCount }, (_, r) => row(...Array.from({ length: colCount }, (_, c) => cell(`${r}${c}`)))));

describe("adding a row or column never grows a span past 50 (item 1)", () => {
  it("Add row below inside a rowspan-50 cell is refused and leaves the document alone", () => {
    const editor = make(grid(50, 2));
    selectCells(editor, 0, 98); // column 0, all 50 rows
    expect(editor.commands.mergeCells()).toBe(true);
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    // Cell index 1 is row 0 column 1, index 4 is row 3 column 1: both rows lie inside the rowspan-50 cell.
    for (const at of [1, 4]) {
      caretInCell(editor, at);
      const before = JSON.stringify(editor.getJSON());
      expect(editor.can().addRowAfter()).toBe(false);
      expect(editor.commands.addRowAfter()).toBe(false);
      expect(editor.chain().focus().addRowAfter().run()).toBe(false);
      expect(JSON.stringify(editor.getJSON())).toBe(before);
    }
    // Below the last row the span does not grow: allowed.
    caretInCell(editor, 50);
    expect(editor.can().addRowAfter()).toBe(true);
    expect(editor.commands.addRowAfter()).toBe(true);
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    editor.destroy();
  });

  it("Add column after inside a colspan-50 cell is refused and leaves the document alone", () => {
    const editor = make(grid(2, 50));
    selectCells(editor, 0, 49); // row 0, all 50 columns
    expect(editor.commands.mergeCells()).toBe(true);
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    for (const at of [1, 4]) {
      caretInCell(editor, at); // row 1, columns 0 and 3: both under the colspan-50 cell
      const before = JSON.stringify(editor.getJSON());
      expect(editor.can().addColumnAfter()).toBe(false);
      expect(editor.commands.addColumnAfter()).toBe(false);
      expect(JSON.stringify(editor.getJSON())).toBe(before);
    }
    // In the merged cell itself the column goes after its right edge: the span does not grow, allowed.
    caretInCell(editor, 0);
    expect(editor.commands.addColumnAfter()).toBe(true);
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    editor.destroy();
  });

  it("adding a row inside a smaller merged block still works and stays valid", () => {
    const editor = make(grid(3, 3));
    selectCells(editor, 0, 4); // 2x2 block top left
    expect(editor.commands.mergeCells()).toBe(true);
    caretInCell(editor, 0);
    expect(editor.can().addRowAfter()).toBe(true);
    expect(editor.commands.addRowAfter()).toBe(true);
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    editor.destroy();
  }, 60_000);
});

describe("pasted column widths are limited the way the native save limits them (item 2)", () => {
  const read = (editor: Editor, html: Record<string, string>) =>
    editor.schema.nodes.tableCell.spec.parseDOM![0].getAttrs!({
      getAttribute: (name: string) => html[name] ?? null,
    } as unknown as HTMLElement) as Record<string, unknown>;

  it("caps each width at 100000, floors it at 0, and drops widths whose count is not the colspan", () => {
    const editor = make(grid(1, 1));
    expect(read(editor, { "data-colwidth": "200000" }).colwidth).toEqual([100000]);
    expect(read(editor, { "data-colwidth": "-5" }).colwidth).toEqual([0]);
    expect(read(editor, { colspan: "2", "data-colwidth": "0,120.5" }).colwidth).toEqual([0, 120.5]);
    expect(read(editor, { colspan: "2", "data-colwidth": "120" }).colwidth ?? null).toBeNull();
    expect(read(editor, { "data-colwidth": "120,80" }).colwidth ?? null).toBeNull();
    const fiftyOne = Array.from({ length: 51 }, () => "10").join(",");
    const wide = read(editor, { colspan: "51", "data-colwidth": fiftyOne });
    expect(wide.colspan).toBe(50);
    expect(wide.colwidth ?? null).toBeNull();
    expect(read(editor, { "data-colwidth": "wide" }).colwidth ?? null).toBeNull();
    editor.destroy();
  }, 60_000);
});

/** A table as the clipboard parser builds it: each cell's attributes come from the real parseDOM rules. */
function parsedTable(editor: Editor, rows: Record<string, string>[][]): PMNode {
  const getAttrs = editor.schema.nodes.tableCell.spec.parseDOM![0].getAttrs!;
  const json = {
    type: "table",
    content: rows.map((cells) => ({
      type: "tableRow",
      content: cells.map((html, i) => ({
        type: "tableCell",
        attrs: getAttrs({ getAttribute: (n: string) => html[n] ?? null } as unknown as HTMLElement) as Record<string, unknown>,
        content: [{ type: "paragraph", content: [{ type: "text", text: `p${i}` }] }],
      })),
    })),
  };
  return editor.schema.nodeFromJSON(json);
}
const fakeViewOf = (editor: Editor) =>
  ({
    get state() {
      return editor.state;
    },
    dispatch: (tr: Transaction) => editor.view.dispatch(tr),
  }) as never;
/**
 * A paste as ProseMirror's doPaste runs it: every plugin's transformPasted, then the first handlePaste that takes
 * it, else a replace. Any exception is left to escape: in a real browser an exception here means ProseMirror never
 * calls preventDefault and the browser's own paste goes into the page, so a test must treat it as a failure.
 * Returns "plugin" when a handlePaste took the paste, "default" when ProseMirror's own replace ran.
 */
function paste(editor: Editor, content: PMNode | Slice): "plugin" | "default" {
  const fakeView = fakeViewOf(editor);
  let slice = content instanceof Slice ? content : new Slice(Fragment.from(content), 0, 0);
  for (const plugin of editor.state.plugins) {
    const transform = plugin.props.transformPasted;
    if (transform) slice = transform.call(plugin, slice, fakeView, false);
  }
  const event = {
    clipboardData: { getData: () => "", files: [], items: [], types: [] },
    preventDefault: () => {},
  } as unknown as ClipboardEvent;
  for (const plugin of editor.state.plugins) {
    const handle = plugin.props.handlePaste;
    if (handle && handle.call(plugin, fakeView, event, slice)) return "plugin";
  }
  const single = slice.openStart === 0 && slice.openEnd === 0 && slice.content.childCount === 1 ? slice.content.firstChild : null;
  const tr = single ? editor.state.tr.replaceSelectionWith(single, false) : editor.state.tr.replaceSelection(slice);
  editor.view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
  return "default";
}

/**
 * A drop as ProseMirror's handleDrop runs it (an internal drag: the dragged slice goes through transformPasted,
 * then handleDrop, then dropPoint and a replace at the drop point; a move deletes the selection first).
 */
function drop(editor: Editor, dragged: Slice, at: number, move: boolean) {
  const fakeView = fakeViewOf(editor);
  let slice = dragged;
  for (const plugin of editor.state.plugins) {
    const transform = plugin.props.transformPasted;
    if (transform) slice = transform.call(plugin, slice, fakeView, false);
  }
  const event = { dataTransfer: { getData: () => "" }, preventDefault: () => {} } as unknown as DragEvent;
  for (const plugin of editor.state.plugins) {
    const handle = plugin.props.handleDrop;
    if (handle && handle.call(plugin, fakeView, event, slice, move)) return;
  }
  const tr = editor.state.tr;
  const insertPos = dropPoint(editor.state.doc, at, slice) ?? at;
  if (move) tr.deleteSelection();
  const pos = tr.mapping.map(insertPos);
  const isNode = slice.openStart === 0 && slice.openEnd === 0 && slice.content.childCount === 1;
  if (isNode) tr.replaceRangeWith(pos, pos, slice.content.firstChild!);
  else tr.replaceRange(pos, pos, slice);
  if (!tr.doc.eq(editor.state.doc)) editor.view.dispatch(tr);
}

const HOSTILE: Record<string, Record<string, string>[][]> = {
  overlap: [[{}, { rowspan: "2" }], [{ colspan: "2" }]],
  overlongRowspan: [[{ rowspan: "50" }, {}], [{}]],
  colspan99: [[{ colspan: "99" }], [{}, {}]],
  hugeWidth: [[{ "data-colwidth": "200000" }]],
  fiftyOneWidths: [[{ colspan: "51", "data-colwidth": Array.from({ length: 51 }, () => "9").join(",") }]],
  ragged: [[{}, {}, {}], [{}]],
  hole: [[{}, {}, { rowspan: "2" }], [{}]],
  badSpans: [[{ rowspan: "0" }, { colspan: "-3" }, { colspan: "2.5" }]],
  wideValid: [[{ colspan: "50" }], Array.from({ length: 50 }, () => ({}))],
  tallValid: Array.from({ length: 50 }, (_, r): Record<string, string>[] => (r === 0 ? [{ rowspan: "50" }, {}] : [{}])),
};

describe("pasted and loaded tables always come out valid (item 3)", () => {
  it("the reviewer's overlapping spans paste becomes a full 2x2 grid with all the text kept", () => {
    const editor = make({ type: "doc", content: [{ type: "paragraph" }] });
    paste(editor, parsedTable(editor, HOSTILE.overlap));
    const json = editor.getJSON() as Json;
    expect(rectangleProblem(json)).toBeNull();
    const text = JSON.stringify(json);
    for (const t of ["p0", "p1"]) expect(text).toContain(t);
    editor.destroy();
  });

  it.each(Object.keys(HOSTILE))("paste %s outside a table", (name) => {
    const editor = make({ type: "doc", content: [{ type: "paragraph" }] });
    paste(editor, parsedTable(editor, HOSTILE[name]));
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    editor.destroy();
  });

  it.each(Object.keys(HOSTILE))("paste %s into a table cell", (name) => {
    const editor = make(grid(3, 3));
    caretInCell(editor, 4);
    paste(editor, parsedTable(editor, HOSTILE[name]));
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    editor.destroy();
  });

  it("a table loaded with a hole, or set later with setContent, is repaired", () => {
    const holed = docOf(row(cell("a"), cell("b"), cell("c", { rowspan: 2 })), row(cell("d")));
    expect(rectangleProblem(holed as Json)).toBe("ragged");
    const editor = make(holed);
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    expect(JSON.stringify(editor.getJSON())).toContain('"d"');
    editor.commands.setContent(docOf(row(cell("x", { colspan: 2 })), row(cell("y"))));
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    editor.destroy();
  }, 60_000);
});

describe("tableIsValid mirrors the Rust check exactly (item 4)", () => {
  const editor = make(grid(1, 1));
  const node = (rows: Json[]) => editor.schema.nodeFromJSON({ type: "table", content: rows });
  const raw = (attrs: Record<string, unknown>) => ({ type: "tableCell", attrs, content: [{ type: "paragraph" }] });
  const plain = { type: "tableCell", content: [{ type: "paragraph" }] };
  const r = (...cells: Json[]) => ({ type: "tableRow", content: cells });
  // The accept/refuse cases of store.rs tests tables_must_be_rectangular_and_unnested_with_spans_counted and
  // table_span_and_width_edge_cases_are_refused, plus the sparse hole the second review found.
  const cases: [string, Json[], boolean][] = [
    ["2x2 plain", [r(plain, plain), r(plain, plain)], true],
    ["ragged", [r(plain, plain), r(plain)], false],
    ["colspan 2 over two", [r(raw({ colspan: 2, rowspan: 1 })), r(plain, plain)], true],
    ["rowspan 2 with room", [r(raw({ colspan: 1, rowspan: 2 }), plain), r(plain)], true],
    ["widths 120,80", [r(raw({ colspan: 2, rowspan: 1, colwidth: [120, 80] }))], true],
    ["colspan 2 over one", [r(raw({ colspan: 2, rowspan: 1 })), r(plain)], false],
    ["rowspan into full row", [r(raw({ colspan: 1, rowspan: 2 }), plain), r(plain, plain)], false],
    ["rowspan past end", [r(raw({ colspan: 1, rowspan: 2 }))], false],
    ["colspan 0", [r(raw({ colspan: 0, rowspan: 1 }))], false],
    ["rowspan 51", [r(raw({ colspan: 1, rowspan: 51 }))], false],
    ["colspan as text", [r(raw({ colspan: "2" }))], false],
    ["colspan 50", [r(raw({ colspan: 50, rowspan: 1 }))], true],
    ["width as text", [r(raw({ colwidth: ["wide"] }))], false],
    ["fractional span", [r(raw({ colspan: 2.5, rowspan: 1 }))], false],
    ["negative width", [r(raw({ colwidth: [-1] }))], false],
    ["width 100001", [r(raw({ colwidth: [100001] }))], false],
    ["widths 0 and 100000", [r(raw({ colwidth: [0, 100000] }))], true],
    ["51 widths", [r(raw({ colwidth: Array.from({ length: 51 }, () => 1) }))], false],
    ["colspan into rowspan from above", [r(plain, raw({ colspan: 1, rowspan: 2 })), r(raw({ colspan: 2, rowspan: 1 }))], false],
    ["sparse hole", [r(plain, plain, raw({ colspan: 1, rowspan: 2 })), r(plain)], false],
    [
      "table inside a blockquote inside a cell",
      [r({ type: "tableCell", content: [{ type: "blockquote", content: [{ type: "table", content: [r(plain)] }] }] })],
      false,
    ],
  ];
  it.each(cases)("%s", (_name, rows, ok) => {
    expect(rustProblem({ type: "doc", content: [{ type: "table", content: rows }] }) === null).toBe(ok);
    expect(tables.tableIsValid(node(rows))).toBe(ok);
  });
});

describe("safety net", () => {
  it("a transaction that writes a broken table straight into the document is repaired in the same step", () => {
    const editor = make({ type: "doc", content: [{ type: "paragraph" }] });
    const broken = editor.schema.nodeFromJSON(docOf(row(cell("a"), cell("b", { rowspan: 2 })), row(cell("c", { colspan: 2 }))).content![0]);
    let repairs = 0;
    editor.on("transaction", ({ appendedTransactions }) => {
      repairs += appendedTransactions.filter((t) => t.getMeta(tables.TABLE_REPAIR_META)).length;
    });
    editor.view.dispatch(editor.state.tr.replaceWith(0, editor.state.doc.content.size, broken));
    expect(rectangleProblem(editor.getJSON() as Json)).toBeNull();
    expect(repairs).toBe(1);
    editor.destroy();
  }, 60_000);
});

// ---------------------------------------------------------------------------------------------
// Fuzz: random sequences of every table action the editor offers, plus hostile pastes.
// ---------------------------------------------------------------------------------------------

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The column-resize drag, as prosemirror-tables' updateColumnWidth writes it. */
function setColumnWidth(editor: Editor, cellPos: number, width: number) {
  const state = editor.state;
  const $cell = state.doc.resolve(cellPos);
  const table = $cell.node(-1);
  const map = TableMap.get(table);
  const start = $cell.start(-1);
  const col = map.colCount($cell.pos - start) + $cell.nodeAfter!.attrs.colspan - 1;
  const tr = state.tr;
  for (let r = 0; r < map.height; r++) {
    const i = r * map.width + col;
    if (r && map.map[i] == map.map[i - map.width]) continue;
    const pos = map.map[i];
    const attrs = table.nodeAt(pos)!.attrs;
    const index = attrs.colspan == 1 ? 0 : col - map.colCount(pos);
    const colwidth = attrs.colwidth ? attrs.colwidth.slice() : Array.from({ length: attrs.colspan }, () => 0);
    colwidth[index] = width;
    tr.setNodeMarkup(start + pos, null, { ...attrs, colwidth });
  }
  if (tr.docChanged) editor.view.dispatch(tr);
}

const report: string[] = [];
describe("fuzz: no sequence of table actions reaches a table the native save refuses", () => {
  afterAll(() => {
    if (process.env.MY28_FUZZ_REPORT) writeFileSync(process.env.MY28_FUZZ_REPORT, report.join("\n") + "\n");
  });
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const STEPS = 220;
  it.each(SEEDS)("seed %i", (seed) => {
    const rand = mulberry32(seed);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
    const editor = make({ type: "doc", content: [{ type: "paragraph" }] });
    let repairs = 0;
    let fromCommand = false;
    const repairedBy: string[] = [];
    const pasteRepairs: string[] = [];
    let op = "";
    editor.on("transaction", ({ transaction, appendedTransactions }) => {
      const n = appendedTransactions.filter((t) => t.getMeta(tables.TABLE_REPAIR_META)).length;
      if (n && fromCommand) repairedBy.push(op);
      if (n && !fromCommand) pasteRepairs.push(`${op} (${rustProblem(transaction.doc.toJSON() as Json)})`);
      repairs += n;
    });
    const log: string[] = [];
    const commands = ["addRowAfter", "deleteRow", "addColumnAfter", "deleteColumn", "mergeCells", "splitCell", "toggleHeaderRow"] as const;
    for (let step = 0; step < STEPS; step++) {
      const cells = cellPositions(editor);
      const roll = rand();
      fromCommand = true;
      if (!cells.length || roll < 0.06) {
        const rows = pick([1, 2, 3, 5, 50]);
        const cols = pick([1, 2, 3, 4, 20]);
        op = `insertTable ${rows}x${cols}`;
        editor.commands.setTextSelection(editor.state.doc.content.size);
        editor.commands.insertTable({ rows, cols, withHeaderRow: rand() < 0.5 });
      } else if (roll < 0.2) {
        const at = Math.floor(rand() * cells.length);
        op = `caret ${at}`;
        caretInCell(editor, at);
      } else if (roll < 0.34) {
        // A block of cells in one table; often a whole column, the way to reach a span of 50.
        const $a = editor.state.doc.resolve(pick(cells));
        const table = $a.node(-1);
        const map = TableMap.get(table);
        const start = $a.start(-1);
        const a = map.findCell($a.pos - start);
        const wholeColumn = rand() < 0.4;
        const headRow = wholeColumn ? map.height - 1 : Math.floor(rand() * map.height);
        const headCol = wholeColumn ? a.left : Math.floor(rand() * map.width);
        const anchorPos = wholeColumn ? map.map[a.left] : $a.pos - start;
        op = `cells ${wholeColumn ? "column" : "block"}`;
        editor.view.dispatch(
          editor.state.tr.setSelection(
            CellSelection.create(editor.state.doc, start + anchorPos, start + map.map[headRow * map.width + headCol]),
          ),
        );
      } else if (roll < 0.72) {
        const name = pick(commands);
        op = name;
        editor.commands[name]();
      } else if (roll < 0.74) {
        op = "deleteTable";
        editor.commands.deleteTable();
      } else if (roll < 0.8) {
        op = "width";
        setColumnWidth(editor, pick(cells), Math.round(rand() * 3000));
      } else if (roll < 0.86) {
        op = "undo";
        editor.commands.undo();
      } else if (roll < 0.9) {
        op = "redo";
        editor.commands.redo();
      } else {
        fromCommand = false;
        const name = pick(Object.keys(HOSTILE));
        op = `paste ${name}`;
        // prosemirror-tables' insertCells can throw on some pastes into merged tables. An exception that escapes
        // the paste handlers lets the browser's own paste run (fourth review), so none may escape: a throw fails.
        paste(editor, parsedTable(editor, HOSTILE[name]));
      }
      log.push(op);
      const json = editor.getJSON() as Json;
      const problem = rectangleProblem(json);
      if (problem) throw new Error(`seed ${seed} step ${step} (${op}): ${problem}\n${log.slice(-12).join("\n")}`);
      editor.state.doc.descendants((node) => {
        if (node.type.name === "table") expect(tables.tableIsValid(node)).toBe(true);
        return node.type.name !== "table" && !node.isTextblock;
      });
    }
    // No path in the fuzz may lean on the safety net: commands, selections, widths, undo, redo and pastes all
    // produce valid tables by themselves (hostile pastes are repaired by transformPasted / the paste guard).
    expect(repairedBy).toEqual([]);
    expect(pasteRepairs).toEqual([]);
    report.push(`seed ${seed}: ${repairs} repairs (${pasteRepairs.join(", ") || "none"})`);
    editor.destroy();
  }, 60_000);
});

// ---------------------------------------------------------------------------------------------
// Fourth repair (T375, after the third review): a paste the library cannot do, nested tables, empty nodes.
// ---------------------------------------------------------------------------------------------

const para = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const tableOf = (...rows: JSONContent[][]): JSONContent => ({
  type: "table",
  content: rows.map((cells) => ({ type: "tableRow", content: cells })),
});
const words = (editor: Editor) => editor.state.doc.textBetween(0, editor.state.doc.content.size, " ", " ");
const textPos = (editor: Editor, text: string) => {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text === text) at = pos;
    return at < 0;
  });
  return at;
};
/** The third reviewer's real-paste repro: a 2x3 header table, then a 50-row table whose th H1 spans 49 rows. */
const reproDoc = (): JSONContent => ({
  type: "doc",
  content: [
    tableOf(
      ["F0", "F1", "F2"].map((t) => cell(t, {}, "tableHeader")),
      ["f0", "f1", "f2"].map((t) => cell(t)),
    ),
    tableOf(
      [cell("H0", {}, "tableHeader"), cell("H1", { rowspan: 49 }, "tableHeader")],
      ...Array.from({ length: 48 }, (_, i) => [cell(`r${i + 1}`)]),
      [cell("L0"), cell("L1")],
    ),
    { type: "paragraph" },
  ],
});
const plain2x2 = (editor: Editor) =>
  editor.schema.nodeFromJSON(tableOf([cell("pa"), cell("pb")], [cell("pc"), cell("pd")]));

describe("a paste the table library cannot do is taken and does nothing (fourth repair, item 1)", () => {
  it("caret in H0 of the rowspan-49 table: pasting a plain 2x2 table never throws and leaves the document as it was", () => {
    const editor = make(reproDoc());
    expect(rustProblem(editor.getJSON() as Json)).toBeNull();
    editor.commands.setTextSelection(textPos(editor, "H0") + 1);
    const before = editor.state.doc;
    let how: string | undefined;
    expect(() => (how = paste(editor, plain2x2(editor)))).not.toThrow();
    // Taken by a handlePaste (so ProseMirror calls preventDefault) and nothing written.
    expect(how).toBe("plugin");
    expect(editor.state.doc.eq(before)).toBe(true);
    editor.destroy();
  }, 60_000);

  it("the same paste into every cell of that table never throws and always leaves valid tables", () => {
    const editor = make(reproDoc());
    const count = cellPositions(editor).length;
    for (let i = 6; i < count; i += 7) {
      editor.commands.setContent(reproDoc());
      caretInCell(editor, i);
      expect(() => paste(editor, plain2x2(editor))).not.toThrow();
      expect(rustProblem(editor.getJSON() as Json)).toBeNull();
    }
    editor.destroy();
  }, 60_000);
});

describe("what a paste in a table reports (paste-report)", () => {
  const heard: PasteReport[] = [];
  beforeEach(() => {
    heard.length = 0;
    setPasteReporter((r) => heard.push(r));
  });
  afterEach(() => setPasteReporter(null));

  const refused = { ...emptyReport(), refused: true };
  /** The paste the table library cannot do, ready to run: the caret is in H0 of the rowspan-49 table. */
  const stuck = () => {
    const editor = make(reproDoc());
    editor.commands.setTextSelection(textPos(editor, "H0") + 1);
    return editor;
  };
  /** The guard's handlePaste alone, on a view whose dispatch of the pasted text fails, before or after it lands. */
  const failingPaste = (editor: Editor, lands: boolean) => {
    const view = {
      get state() {
        return editor.state;
      },
      dispatch: (tr: Transaction) => {
        if (!tr.docChanged || lands) editor.view.dispatch(tr);
        if (tr.docChanged) throw new Error("dispatch failed");
      },
    } as never;
    const event = { clipboardData: { getData: () => "" } } as unknown as ClipboardEvent;
    const slice = new Slice(Fragment.from(plain2x2(editor)), 0, 0);
    return editor.state.plugins.some((plugin) => plugin.props.handlePaste?.call(plugin, view, event, slice));
  };

  it("says once that a refused paste was refused, and changes nothing", () => {
    const editor = stuck();
    const before = editor.state.doc;
    expect(paste(editor, plain2x2(editor))).toBe("plugin");
    expect(heard).toEqual([refused]);
    expect(editor.state.doc.eq(before)).toBe(true);
    editor.destroy();
  }, 60_000);

  it("says nothing about a paste that lands", () => {
    const editor = make(grid(2, 2));
    caretInCell(editor, 0);
    const before = editor.state.doc;
    expect(paste(editor, plain2x2(editor))).toBe("plugin");
    expect(editor.state.doc.eq(before)).toBe(false);
    expect(heard).toEqual([]);
    editor.destroy();
  }, 60_000);

  it("says a paste that failed before reaching the page was refused", () => {
    const editor = make(grid(2, 2));
    caretInCell(editor, 0);
    const before = editor.state.doc;
    expect(failingPaste(editor, false)).toBe(true);
    expect(heard).toEqual([refused]);
    expect(editor.state.doc.eq(before)).toBe(true);
    editor.destroy();
  }, 60_000);

  it("does not say nothing was pasted when the text landed before the failure", () => {
    const editor = make(grid(2, 2));
    caretInCell(editor, 0);
    const before = editor.state.doc;
    expect(failingPaste(editor, true)).toBe(true);
    expect(editor.state.doc.eq(before)).toBe(false);
    expect(heard).toEqual([]);
    editor.destroy();
  }, 60_000);

  it("says once when merged cells had to be split to fit", () => {
    const editor = make(grid(2, 2));
    caretInCell(editor, 0);
    const mergedPaste = editor.schema.nodeFromJSON(
      tableOf([cell("p1"), cell("p2", { rowspan: 2 })], [cell("p3")]),
    );
    expect(paste(editor, mergedPaste)).toBe("plugin");
    expect(heard).toEqual([{ ...emptyReport(), split: true }]);
    for (const w of ["p1", "p2", "p3"]) expect(words(editor)).toContain(w);
    expect(rustProblem(editor.getJSON() as Json)).toBeNull();
    editor.destroy();
  }, 60_000);
});

const MIXED: Record<string, (tag: string) => JSONContent[]> = {
  "a paragraph then a table": (tag) => [para(`lead${tag}`), tableOf([cell(`in${tag}`), cell(`in2${tag}`)])],
  "a blockquote holding a table": (tag) => [{ type: "blockquote", content: [tableOf([cell(`in${tag}`)], [cell(`in2${tag}`)])] }],
  "a list item holding a table": (tag) => [
    { type: "bulletList", content: [{ type: "listItem", content: [para(`li${tag}`), tableOf([cell(`in${tag}`)])] }] },
  ],
};
const mixedSlice = (editor: Editor, name: string, tag: string, openStart = 0) =>
  new Slice(Fragment.from(MIXED[name](tag).map((j) => editor.schema.nodeFromJSON(j))), openStart, 0);
const wordsOf = (json: JSONContent[]): string[] => JSON.stringify(json).match(/"text":"([^"]+)"/g)!.map((m) => m.slice(8, -1));

describe("tables never nest (fourth repair, item 2)", () => {
  it.each(Object.keys(MIXED))("pasting %s with the caret in a cell keeps every word and nests nothing", (name) => {
    for (const openStart of [0, 1]) {
      if (openStart && !MIXED[name]("x")[0].type!.startsWith("paragraph")) continue;
      const editor = make(grid(2, 2));
      caretInCell(editor, 3);
      paste(editor, mixedSlice(editor, name, "X", openStart));
      const json = editor.getJSON() as Json;
      expect(rustProblem(json)).toBeNull();
      for (const w of wordsOf(MIXED[name]("X"))) expect(words(editor)).toContain(w);
      // The words land in the table, where the caret was, not in a new table after it.
      expect((editor.getJSON() as Json).content!.filter((n) => n.type === "table")).toHaveLength(1);
      editor.destroy();
    }
  });

  it("pasting cells into a cell is still a cell paste (the library fills the cells, nothing is flattened)", () => {
    const editor = make(grid(2, 2));
    caretInCell(editor, 0);
    paste(editor, editor.schema.nodeFromJSON(tableOf([cell("A1"), cell("A2")])));
    const rows = rowsOf(editor);
    expect(JSON.stringify(rows[0].content![0])).toContain("A1");
    expect(JSON.stringify(rows[0].content![1])).toContain("A2");
    expect(rustProblem(editor.getJSON() as Json)).toBeNull();
    editor.destroy();
  });

  it("a pasted table whose cell holds a blockquote holding a table comes in flat, outside a table too", () => {
    const editor = make({ type: "doc", content: [{ type: "paragraph" }] });
    const inner = { type: "blockquote", content: [tableOf([cell("deep1"), cell("deep2")])] };
    paste(editor, editor.schema.nodeFromJSON(tableOf([{ type: "tableCell", content: [para("outer"), inner] }])));
    expect(rustProblem(editor.getJSON() as Json)).toBeNull();
    for (const w of ["outer", "deep1", "deep2"]) expect(words(editor)).toContain(w);
    editor.destroy();
  });

  it.each([
    ["cell > blockquote > table", { type: "blockquote", content: [tableOf([cell("n1"), cell("n2")], [cell("n3"), cell("n4")])] }],
    [
      "cell > list > list item > table",
      { type: "bulletList", content: [{ type: "listItem", content: [para("li"), tableOf([cell("n1")], [cell("n2")])] }] },
    ],
    [
      "cell > blockquote > list > table > cell > blockquote > table",
      {
        type: "blockquote",
        content: [
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [
                  para("li"),
                  tableOf([{ type: "tableCell", content: [para("n1"), { type: "blockquote", content: [tableOf([cell("n2")])] }] }]),
                ],
              },
            ],
          },
        ],
      },
    ],
  ])("the safety net unwraps a table found at %s, keeping every word, in the same step", (_name, nested) => {
    const editor = make({ type: "doc", content: [{ type: "paragraph" }] });
    const outer = editor.schema.nodeFromJSON(tableOf([{ type: "tableCell", content: [para("o"), nested] }, cell("p")]));
    let repairs = 0;
    editor.on("transaction", ({ appendedTransactions }) => {
      repairs += appendedTransactions.filter((t) => t.getMeta(tables.TABLE_REPAIR_META)).length;
    });
    expect(tables.tableIsValid(outer)).toBe(false);
    editor.view.dispatch(editor.state.tr.replaceWith(0, editor.state.doc.content.size, outer));
    expect(rustProblem(editor.getJSON() as Json)).toBeNull();
    for (const w of ["o", "p", "n1", "n2"]) expect(words(editor).split(" ")).toContain(w);
    expect(repairs).toBe(1);
    editor.destroy();
  }, 60_000);

  it("a document loaded with a nested table opens repaired, every word kept", () => {
    const nested = { type: "blockquote", content: [tableOf([cell("deep")])] };
    const editor = make({ type: "doc", content: [tableOf([{ type: "tableCell", content: [para("top"), nested] }])] });
    expect(rustProblem(editor.getJSON() as Json)).toBeNull();
    for (const w of ["top", "deep"]) expect(words(editor)).toContain(w);
    editor.destroy();
  });

  it("dropping a table into a cell never leaves a nested table", () => {
    const editor = make({ type: "doc", content: [tableOf([cell("A"), cell("B")]), para("after")] });
    for (const name of Object.keys(MIXED)) {
      drop(editor, mixedSlice(editor, name, "D"), cellPositions(editor)[0] + 2, false);
      expect(rustProblem(editor.getJSON() as Json)).toBeNull();
    }
    editor.destroy();
  });
});

describe("repairTable fills an empty cell and removes an empty table (fourth repair, item 3)", () => {
  it("an empty cell gets an empty paragraph; a row with no cells goes; text kept", () => {
    const editor = make({ type: "doc", content: [{ type: "paragraph" }] });
    const s = editor.schema;
    const table = s.nodes.table.create(null, [
      s.nodes.tableRow.create(null, [s.nodes.tableCell.create(null, []), s.nodes.tableCell.create(null, s.nodes.paragraph.create(null, s.text("kept")))]),
      s.nodes.tableRow.create(null, []),
      s.nodes.tableRow.create(null, [s.nodes.tableCell.createAndFill()!, s.nodes.tableCell.createAndFill()!]),
    ]);
    expect(tables.tableIsValid(table)).toBe(false);
    editor.view.dispatch(editor.state.tr.replaceWith(0, editor.state.doc.content.size, table));
    expect(rustProblem(editor.getJSON() as Json)).toBeNull();
    expect(words(editor)).toContain("kept");
    editor.destroy();
  }, 60_000);

  it("a document loaded with a table that has no rows opens with an empty paragraph in its place", () => {
    for (const table of [{ type: "table" }, { type: "table", content: [{ type: "tableRow" }] }]) {
      const editor = make({ type: "doc", content: [para("before"), table] });
      const json = editor.getJSON() as Json;
      expect(rustProblem(json)).toBeNull();
      expect(json.content!.map((n) => n.type)).toEqual(["paragraph", "paragraph"]);
      editor.destroy();
    }
  });

  it("a table with no rows, or rows with no cells, never stays: pasted it becomes an empty paragraph", () => {
    for (const rows of [0, 1, 2]) {
      // Written straight in, the library's fixTables (which runs before the safety net) removes it.
      const editor = make({ type: "doc", content: [para("before")] });
      const s = editor.schema;
      const table = s.nodes.table.create(null, Array.from({ length: rows }, () => s.nodes.tableRow.create(null, [])));
      const end = editor.state.doc.content.size;
      editor.view.dispatch(editor.state.tr.step(new ReplaceStep(end, end, new Slice(Fragment.from(table), 0, 0))));
      expect(rustProblem(editor.getJSON() as Json)).toBeNull();
      expect(words(editor)).toContain("before");
      // Pasted, transformPasted's repair puts an empty paragraph in its place.
      editor.commands.setTextSelection(editor.state.doc.content.size);
      paste(editor, new Slice(Fragment.from([s.nodes.paragraph.create(null, s.text("x")), table]), 0, 0));
      const json = editor.getJSON() as Json;
      expect(rustProblem(json)).toBeNull();
      expect(json.content!.some((n) => n.type === "table")).toBe(false);
      expect(words(editor)).toContain("before");
      editor.destroy();
    }
  }, 60_000);
});

/** Two cells of the same table (a cell selection cannot cross tables), as a mouse drag would select. */
const selectInOneTable = (editor: Editor, rand: () => number) => {
  const cells = cellPositions(editor);
  const $a = editor.state.doc.resolve(cells[Math.floor(rand() * cells.length)]);
  const table = $a.node(-1);
  const start = $a.start(-1);
  const map = TableMap.get(table);
  const head = start + map.map[Math.floor(rand() * map.map.length)];
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, $a.pos, head)));
};
const dropReport: string[] = [];
describe("fuzz: mixed pastes into cells and drops never reach a table the native save refuses", () => {
  afterAll(() => {
    if (process.env.MY28_FUZZ_REPORT) writeFileSync(process.env.MY28_FUZZ_REPORT + ".mixed", dropReport.join("\n") + "\n");
  });
  it.each([1, 2, 3, 4, 5, 6, 7, 8])("seed %i", (seed) => {
    const rand = mulberry32(seed * 7919);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
    const editor = make({ type: "doc", content: [{ type: "paragraph" }] });
    const pasteRepairs: string[] = [];
    let dropRepairs = 0;
    const noops: string[] = [];
    let op = "";
    editor.on("transaction", ({ transaction, appendedTransactions }) => {
      const n = appendedTransactions.filter((t) => t.getMeta(tables.TABLE_REPAIR_META)).length;
      if (!n) return;
      if (op.startsWith("drop")) dropRepairs += n;
      else pasteRepairs.push(`${op} (${rustProblem(transaction.doc.toJSON() as Json)})`);
    });
    const log: string[] = [];
    for (let step = 0; step < 150; step++) {
      // Dropped copies of cells can double the document each step: start over before it gets slow.
      if (editor.state.doc.content.size > 20000) editor.commands.setContent(grid(3, 3));
      const cells = cellPositions(editor);
      const roll = rand();
      if (!cells.length || roll < 0.08) {
        op = "insertTable";
        editor.commands.setTextSelection(editor.state.doc.content.size);
        editor.commands.insertTable({ rows: pick([1, 2, 3]), cols: pick([1, 2, 3]), withHeaderRow: rand() < 0.5 });
      } else if (roll < 0.2) {
        op = "merge";
        selectInOneTable(editor, rand);
        editor.commands.mergeCells();
      } else if (roll < 0.55) {
        const name = pick(Object.keys(MIXED));
        const tag = `s${step}`;
        const openStart = name.startsWith("a paragraph") && rand() < 0.5 ? 1 : 0;
        op = `paste ${name} open ${openStart}`;
        caretInCell(editor, Math.floor(rand() * cells.length));
        if (rand() < 0.3) {
          selectInOneTable(editor, rand);
          op += " over cells";
        }
        const lostBefore = editor.state.doc;
        paste(editor, mixedSlice(editor, name, tag, openStart));
        // Either the paste lands with every word, or (a paste the library cannot do here) nothing changes at all.
        if (editor.state.doc.eq(lostBefore)) noops.push(op);
        else
          for (const w of wordsOf(MIXED[name](tag)))
            if (!words(editor).includes(w)) {
              throw new Error(`seed ${seed} step ${step} (${op}): lost ${w}`);
            }
      } else if (roll < 0.65) {
        op = "paste hostile";
        caretInCell(editor, Math.floor(rand() * cells.length));
        paste(editor, parsedTable(editor, HOSTILE[pick(Object.keys(HOSTILE))]));
      } else if (roll < 0.9) {
        // Drag something and drop it anywhere: the selected cells, a text range, or a mixed slice from outside.
        const kind = rand();
        let dragged: Slice;
        let move = false;
        if (kind < 0.35) {
          selectInOneTable(editor, rand);
          dragged = editor.state.selection.content();
          move = rand() < 0.5;
          op = `drop cells${move ? " moved" : ""}`;
        } else if (kind < 0.6) {
          const size = editor.state.doc.content.size;
          const a = Math.floor(rand() * size);
          const b = Math.min(size, a + Math.floor(rand() * 30));
          editor.view.dispatch(editor.state.tr.setSelection(TextSelection.between(editor.state.doc.resolve(a), editor.state.doc.resolve(b))));
          dragged = editor.state.selection.content();
          move = rand() < 0.5;
          op = `drop range${move ? " moved" : ""}`;
        } else {
          dragged = mixedSlice(editor, pick(Object.keys(MIXED)), `d${step}`);
          op = "drop mixed";
        }
        if (dragged.size) drop(editor, dragged, Math.floor(rand() * (editor.state.doc.content.size + 1)), move);
      } else if (roll < 0.95) {
        op = "undo";
        editor.commands.undo();
      } else {
        op = "redo";
        editor.commands.redo();
      }
      log.push(op);
      const problem = rustProblem(editor.getJSON() as Json);
      if (problem) throw new Error(`seed ${seed} step ${step} (${op}): ${problem}\n${log.slice(-10).join("\n")}`);
    }
    // Pastes into cells must be made safe before they land (the paste guard); only drops may lean on the net.
    expect(pasteRepairs).toEqual([]);
    dropReport.push(`seed ${seed}: drop repairs by the safety net ${dropRepairs}; pastes that did nothing: ${noops.length} (${noops.join(", ") || "none"})`);
    editor.destroy();
  }, 120_000);
});
