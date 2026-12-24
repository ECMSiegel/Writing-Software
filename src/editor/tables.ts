import { Extension, Node, mergeAttributes } from "@tiptap/core";
import { Fragment, Slice, type Node as PMNode, type NodeType, type Schema, type ResolvedPos } from "@tiptap/pm/model";
import {
  EditorState,
  Plugin,
  TextSelection,
  Selection,
  type Transaction,
} from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { closeHistory } from "@tiptap/pm/history";
import {
  addColumnAfter,
  addRowAfter,
  cellAround,
  deleteColumn,
  deleteRow,
  deleteTable,
  columnResizing,
  fixTables,
  handlePaste,
  isInTable,
  __pastedCells as pastedCells,
  mergeCells as pmMergeCells,
  selectionCell,
  splitCell,
  CellSelection,
  TableMap,
  tableEditing,
  toggleHeader,
} from "@tiptap/pm/tables";
import { emptyReport, reportPaste } from "./pasteReport";
import "./tables.css";

export type InsertTableOptions = { rows?: number; cols?: number; withHeaderRow?: boolean };

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tables: {
      insertTable: (options?: InsertTableOptions) => ReturnType;
      addRowAfter: () => ReturnType;
      deleteRow: () => ReturnType;
      addColumnAfter: () => ReturnType;
      deleteColumn: () => ReturnType;
      toggleHeaderRow: () => ReturnType;
      mergeCells: () => ReturnType;
      splitCell: () => ReturnType;
      deleteTable: () => ReturnType;
    };
  }
}

/** Cells hold any block except a table (tables cannot nest). */
const CELL_CONTENT =
  "(paragraph | heading | bulletList | orderedList | blockquote | codeBlock | horizontalRule | image)+";

const ROLES: Record<string, string> = {
  table: "table",
  tableRow: "row",
  tableCell: "cell",
  tableHeader: "header_cell",
};

/** Adds prosemirror-tables' `tableRole` to the four node specs. */
const TableRoles = Extension.create({
  name: "tableRoles",
  extendNodeSchema(extension) {
    const tableRole = ROLES[extension.name];
    return tableRole ? { tableRole } : {};
  },
});

const MAX_SPAN = 50;
const span = (element: HTMLElement, name: string) => {
  const n = Number(element.getAttribute(name));
  return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_SPAN) : 1;
};

/** Cell spans and column widths, as prosemirror-tables reads them (`colwidth` is one width per column covered). */
const spanAttrs = () => ({
  colspan: {
    default: 1,
    parseHTML: (element: HTMLElement) => span(element, "colspan"),
    renderHTML: (attrs: Record<string, unknown>) => (attrs.colspan === 1 ? {} : { colspan: attrs.colspan }),
  },
  rowspan: {
    default: 1,
    parseHTML: (element: HTMLElement) => span(element, "rowspan"),
    renderHTML: (attrs: Record<string, unknown>) => (attrs.rowspan === 1 ? {} : { rowspan: attrs.rowspan }),
  },
  colwidth: {
    default: null,
    parseHTML: (element: HTMLElement) => {
      // One width per column covered, as prosemirror-tables' getCellAttrs requires; each 0-100000 as store.rs allows.
      const widths = element.getAttribute("data-colwidth")?.split(",").map(Number);
      if (!widths || widths.length !== span(element, "colspan") || !widths.every(Number.isFinite)) return null;
      return widths.map((w) => Math.min(Math.max(w, 0), MAX_WIDTH));
    },
    renderHTML: (attrs: Record<string, unknown>) =>
      Array.isArray(attrs.colwidth) ? { "data-colwidth": attrs.colwidth.join(",") } : {},
  },
});

const Table = Node.create({
  name: "table",
  group: "block",
  content: "tableRow+",
  isolating: true,
  parseHTML() {
    return [{ tag: "table" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["table", mergeAttributes(HTMLAttributes), ["tbody", 0]];
  },
  addProseMirrorPlugins() {
    // Resizing first: it draws the column borders you can drag and keeps `colwidth` on the cells.
    return [columnResizing({ handleWidth: 5, cellMinWidth: 40 }), tablePasteGuard(), tableEditing(), tableSafetyNet()];
  },
});

const TableRow = Node.create({
  name: "tableRow",
  content: "(tableCell | tableHeader)+",
  parseHTML() {
    return [{ tag: "tr" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["tr", mergeAttributes(HTMLAttributes), 0];
  },
});

const TableHeader = Node.create({
  name: "tableHeader",
  content: CELL_CONTENT,
  isolating: true,
  addAttributes: spanAttrs,
  parseHTML() {
    return [{ tag: "th" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["th", mergeAttributes(HTMLAttributes), 0];
  },
});

const TableCell = Node.create({
  name: "tableCell",
  content: CELL_CONTENT,
  isolating: true,
  addAttributes: spanAttrs,
  parseHTML() {
    return [{ tag: "td" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["td", mergeAttributes(HTMLAttributes), 0];
  },
});

function createTable(schema: Schema, rows: number, cols: number, withHeaderRow: boolean): PMNode {
  const type = (name: string): NodeType => schema.nodes[name];
  const cell = (t: NodeType) => t.createAndFill()!;
  const rowNodes: PMNode[] = [];
  for (let r = 0; r < rows; r++) {
    const cellType = withHeaderRow && r === 0 ? type("tableHeader") : type("tableCell");
    const cells: PMNode[] = [];
    for (let c = 0; c < cols; c++) cells.push(cell(cellType));
    rowNodes.push(type("tableRow").create(null, cells));
  }
  return type("table").create(null, rowNodes);
}

/** Tab/Shift-Tab step between cells; inside a list the list's own indent keys win. */
const insideList = (state: EditorState) => {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "listItem") return true;
  return false;
};

/**
 * Position just inside a cell's content where a caret should land:
 * forward Tab lands at the content start, Shift-Tab at the content end,
 * so typing appends in the previous cell instead of replacing it.
 */
function caretInsideCell(doc: PMNode, cellPos: number, cellSize: number, dir: 1 | -1): Selection | null {
  if (dir === 1) {
    const $start = doc.resolve(cellPos + 1);
    return TextSelection.findFrom($start, 1, true);
  }
  const $end = doc.resolve(cellPos + cellSize - 1);
  return TextSelection.findFrom($end, -1, true);
}

/** Next/previous cell's open-token position, in reading order (a merged cell counts once). */
function findNextCellPos($cell: ResolvedPos, dir: 1 | -1): number | null {
  const table = $cell.node(-1);
  const start = $cell.start(-1);
  const map = TableMap.get(table);
  const cells = map.cellsInRect({ left: 0, top: 0, right: map.width, bottom: map.height });
  const at = cells.indexOf($cell.pos - start);
  const next = at < 0 ? undefined : cells[at + dir];
  return next === undefined ? null : next + start;
}

export const TableKeys = Extension.create({
  name: "tableKeys",
  priority: 1000,
  addKeyboardShortcuts() {
    const step = (dir: 1 | -1) => () => {
      let addedRow = false;
      const handled = this.editor.commands.command(({ state, view, tr, dispatch, chain }) => {
        if (insideList(state)) return false;
        const doc = state.doc;
        // In a mounted view the DOM caret is authoritative: the editor state
        // can lag one keystroke behind it right after a mouse click, before
        // PM processes the DOM selectionchange, which made the first Tab
        // navigate from the wrong cell. The state residue is a fallback for
        // headless contexts where no view/DOM selection exists.
        let $cell: ResolvedPos | null = null;
        if (view) {
          try {
            const dom = view.dom;
            const domSel = dom.ownerDocument.defaultView?.getSelection?.() ?? null;
            if (domSel?.anchorNode && dom.contains(domSel.anchorNode)) {
              const pos = view.posAtDOM(domSel.anchorNode, domSel.anchorOffset);
              $cell = cellAround(doc.resolve(pos)) ?? null;
            }
          } catch {
            $cell = null;
          }
        }
        if (!$cell && isInTable(state)) {
          try {
            $cell = selectionCell(state);
          } catch {
            $cell = null;
          }
        }
        if (!$cell) return false;
        const nextPos = findNextCellPos($cell, dir);
        if (nextPos == null) {
          if (dir !== 1) return false;
          const tableStart = $cell.start(-1);
          const tablePos = tableStart - 1;
          const lastCell = doc.nodeAt($cell.pos);
          const target = lastCell ? caretInsideCell(doc, $cell.pos, lastCell.nodeSize, 1) : null;
          const beforeSel = tr.selection;
          // $cell comes from the DOM caret and state.selection can lag it by a keystroke.
          if (!chain().setTextSelection(target ? target.from : $cell.pos + 1).addRowAfter().run()) {
            tr.setSelection(beforeSel);
            return false;
          }
          const table = tr.doc.nodeAt(tablePos);
          if (!table || table.type.name !== "table") return true;
          const map = TableMap.get(table);
          const firstCellPos = tableStart + map.map[(map.height - 1) * map.width];
          const firstCell = tr.doc.nodeAt(firstCellPos);
          const caret = firstCell ? caretInsideCell(tr.doc, firstCellPos, firstCell.nodeSize, 1) : null;
          if (dispatch) {
            closeHistory(tr);
            if (caret) tr.setSelection(caret).scrollIntoView();
            addedRow = true;
          }
          return true;
        }
        const cellNode = doc.nodeAt(nextPos);
        if (!cellNode) return false;
        const caret = caretInsideCell(doc, nextPos, cellNode.nodeSize, dir);
        if (!caret) return false;
        if (dispatch) {
          tr.setSelection(caret).scrollIntoView();
          dispatch(tr);
        }
        return true;
      });
      // Close the history group after adding the row so typing straight into the new cell is its own Undo step.
      if (addedRow && this.editor.view) this.editor.view.dispatch(closeHistory(this.editor.state.tr));
      return handled;
    };
    return { Tab: step(1), "Shift-Tab": step(-1) };
  },
});

type TableCommand = (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean;

const MAX_WIDTH = 100000;
/** store.rs: a missing or null span counts as 1; otherwise a whole JSON number from 1 to 50 (`as_i64`, so never text). */
const spanOk = (v: unknown) => v == null || (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_SPAN);
/** store.rs: `colwidth` is null, or a list of at most 50 numbers, each 0 to 100000 (fractions allowed). */
function widthsOk(w: unknown): boolean {
  if (w == null) return true;
  if (!Array.isArray(w) || w.length > MAX_SPAN) return false;
  // An index loop, not every(): every() skips the holes of a sparse array, which JSON writes as null and Rust refuses.
  for (let i = 0; i < w.length; i++) {
    const n = w[i];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > MAX_WIDTH) return false;
  }
  return true;
}

/**
 * True when the native save (store.rs `validate_node`) would accept this table. Mirrors it rule by rule:
 * - "Empty structural node": a table, row or cell with no children is refused.
 * - cell rule "Table cell span must be a whole number from 1 to 50": `spanOk` on colspan and rowspan.
 * - cell rule "Invalid table column width": `widthsOk` on colwidth.
 * - table rule "Table rows must all have the same number of cells": cells are laid on a grid row by row, each
 *   starting at the first free column; a rowspan past the last row or any overlap is refused; every row of the
 *   finished grid must be exactly `columns` long with no empty square (checked by index, holes count).
 * - `inside_table` "Tables cannot be nested": a table anywhere inside this one, at any depth, is refused.
 * Stricter than Rust in one place only: NaN or Infinity as a span is refused here (JSON would write it as null).
 */
export function tableIsValid(table: PMNode): boolean {
  const rows = table.childCount;
  if (rows === 0) return false;
  let nested = false;
  table.descendants((node) => {
    if (node.type.name === "table") nested = true;
    return !nested && !node.isTextblock;
  });
  if (nested) return false;
  const taken: boolean[][] = Array.from({ length: rows }, () => []);
  let columns = 0;
  for (let r = 0; r < rows; r++) {
    const row = table.child(r);
    if (row.childCount === 0) return false;
    let col = 0;
    for (let i = 0; i < row.childCount; i++) {
      const cell = row.child(i);
      if (cell.childCount === 0) return false;
      const { colspan, rowspan, colwidth } = cell.attrs;
      if (!spanOk(colspan) || !spanOk(rowspan) || !widthsOk(colwidth)) return false;
      const across = (colspan ?? 1) as number;
      const down = (rowspan ?? 1) as number;
      while (taken[r][col]) col++;
      if (r + down > rows) return false;
      for (let rr = r; rr < r + down; rr++)
        for (let cc = col; cc < col + across; cc++) {
          if (taken[rr][cc]) return false;
          taken[rr][cc] = true;
        }
      col += across;
      columns = Math.max(columns, col);
    }
  }
  for (const row of taken) {
    if (row.length !== columns) return false;
    for (let c = 0; c < columns; c++) if (!row[c]) return false;
  }
  return true;
}

function everyTableValid(doc: PMNode): boolean {
  let ok = true;
  doc.descendants((node) => {
    if (!ok) return false;
    if (node.type.name === "table") ok = tableIsValid(node);
    return node.type.name !== "table" && !node.isTextblock;
  });
  return ok;
}

/**
 * Runs a table command on a private copy of the state, lets the library's own fixTables tidy the result as the
 * live editor would, and refuses the command (can() false, document untouched) when any table would then be one
 * the native save refuses, for example a span growing past 50 when a row or column is added inside it.
 */
const guarded =
  (command: TableCommand) =>
  () =>
  ({ state, tr, dispatch }: { state: EditorState; tr: Transaction; dispatch?: (tr: Transaction) => void }) => {
    const copy = EditorState.create({ doc: state.doc, selection: state.selection });
    let result: Transaction | null = null;
    if (!command(copy, (t) => (result = t)) || !result) return false;
    const done = result as Transaction;
    let after = copy.apply(done);
    const fix = fixTables(after);
    if (fix) after = after.apply(fix);
    if (!everyTableValid(after.doc)) return false;
    if (dispatch) {
      done.steps.forEach((step) => tr.step(step));
      tr.setSelection(Selection.fromJSON(tr.doc, done.selection.toJSON()));
    }
    return true;
  };

/** Meta set on the safety net's repair transaction. */
export const TABLE_REPAIR_META = "personalWordTableRepair";

const withCells = (table: PMNode, change: (cell: PMNode) => PMNode) => {
  const rows: PMNode[] = [];
  table.forEach((row) => {
    const cells: PMNode[] = [];
    row.forEach((cell) => cells.push(change(cell)));
    rows.push(row.copy(Fragment.from(cells)));
  });
  return table.copy(Fragment.from(rows));
};

/** A table's cells' blocks in reading order (row by row, cell by cell), tables inside them unwrapped too: every word kept. */
function cellBlocks(table: PMNode): PMNode[] {
  const blocks: PMNode[] = [];
  table.forEach((row) => row.forEach((cell) => unwrapTables(cell.content).forEach((block) => blocks.push(block))));
  return blocks;
}

/** The same content with every table in it, at any depth, replaced by its cells' blocks (store.rs refuses nesting). */
function unwrapTables(fragment: Fragment): Fragment {
  let changed = false;
  const nodes: PMNode[] = [];
  fragment.forEach((node) => {
    if (node.type.name === "table") {
      changed = true;
      nodes.push(...cellBlocks(node));
    } else if (node.isTextblock || !node.childCount) nodes.push(node);
    else {
      const content = unwrapTables(node.content);
      if (content === node.content) return void nodes.push(node);
      changed = true;
      // A blockquote or list item that held only an empty table keeps its required content.
      nodes.push(content.childCount ? node.copy(content) : (node.type.createAndFill(node.attrs, null, node.marks) ?? node.copy(content)));
    }
  });
  return changed ? Fragment.from(nodes) : fragment;
}

/**
 * A valid replacement for a table the native save would refuse, or null when it is already valid. First the
 * structure: a table inside a cell is unwrapped into that cell, an empty cell gets an empty paragraph, a row with
 * no cells goes, and a table left with no cells becomes an empty paragraph (it holds no text; removing it instead
 * could leave a blockquote or list item empty). Then bad widths are dropped; if that is not enough every span goes
 * back to 1 (each cell keeps its text) and short rows are padded with empty cells to a full rectangle.
 */
function repairTable(input: PMNode): PMNode | null {
  if (tableIsValid(input)) return null;
  const schema = input.type.schema;
  const sound: PMNode[] = [];
  input.forEach((row) => {
    const cells: PMNode[] = [];
    row.forEach((cell) => {
      const content = unwrapTables(cell.content);
      if (content === cell.content && content.childCount) return void cells.push(cell);
      cells.push(cell.type.create(cell.attrs, content.childCount ? content : schema.nodes.paragraph.create(), cell.marks));
    });
    if (cells.length) sound.push(row.copy(Fragment.from(cells)));
  });
  if (!sound.length) return schema.nodes.paragraph.create();
  const table = input.copy(Fragment.from(sound));
  if (tableIsValid(table)) return table;
  const widthsDropped = withCells(table, (cell) =>
    widthsOk(cell.attrs.colwidth) ? cell : cell.type.create({ ...cell.attrs, colwidth: null }, cell.content, cell.marks),
  );
  if (tableIsValid(widthsDropped)) return widthsDropped;
  const flat = withCells(table, (cell) =>
    cell.type.create({ ...cell.attrs, colspan: 1, rowspan: 1, colwidth: null }, cell.content, cell.marks),
  );
  let width = 0;
  flat.forEach((row) => (width = Math.max(width, row.childCount)));
  const rows: PMNode[] = [];
  flat.forEach((row) => {
    const cells: PMNode[] = [];
    row.forEach((cell) => cells.push(cell));
    while (cells.length < width) cells.push((row.lastChild ?? row.type.schema.nodes.tableCell.create()).type.createAndFill()!);
    rows.push(row.copy(Fragment.from(cells)));
  });
  return flat.copy(Fragment.from(rows));
}

/** Pasted content with every table made valid; a table inside a cell (an open slice of cells) is unwrapped. */
function repairFragment(fragment: Fragment, inCell = false): Fragment {
  let changed = false;
  const nodes: PMNode[] = [];
  fragment.forEach((node) => {
    let next = node;
    if (node.type.name === "table" && inCell) {
      changed = true;
      return void nodes.push(...cellBlocks(node));
    }
    if (node.type.name === "table") next = repairTable(node) ?? node;
    else if (!node.isTextblock && node.childCount) {
      const role = node.type.spec.tableRole;
      const content = repairFragment(node.content, inCell || role === "cell" || role === "header_cell");
      if (content !== node.content) next = node.copy(content);
    }
    if (next !== node) changed = true;
    nodes.push(next);
  });
  return changed ? Fragment.from(nodes) : fragment;
}

/** A transaction replacing every table in the document the native save would refuse, or null. */
export function repairTables(state: EditorState): Transaction | null {
  const bad: { pos: number; node: PMNode; fixed: PMNode }[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name === "table") {
      const fixed = repairTable(node);
      if (fixed) bad.push({ pos, node, fixed });
      return false;
    }
    return !node.isTextblock;
  });
  if (!bad.length) return null;
  const tr = state.tr;
  for (const { pos, node, fixed } of bad.reverse()) tr.replaceWith(pos, pos + node.nodeSize, fixed);
  return tr.setMeta(TABLE_REPAIR_META, true);
}

/** True when any cell inside `fragment` spans more than one row or column. */
const hasSpan = (fragment: Fragment): boolean => {
  let found = false;
  fragment.forEach((node) => {
    if (found || node.isTextblock) return;
    const role = node.type.spec.tableRole;
    if ((role === "cell" || role === "header_cell") && ((node.attrs.colspan ?? 1) > 1 || (node.attrs.rowspan ?? 1) > 1))
      found = true;
    else if (node.childCount) found = hasSpan(node.content);
  });
  return found;
};

/** The same content with every cell's spans set to 1 and its widths dropped (the library pads the rows itself). */
function flattenCells(fragment: Fragment): Fragment {
  const nodes: PMNode[] = [];
  fragment.forEach((node) => {
    const role = node.type.spec.tableRole;
    if (role === "cell" || role === "header_cell")
      nodes.push(node.type.create({ ...node.attrs, colspan: 1, rowspan: 1, colwidth: null }, node.content, node.marks));
    else nodes.push(node.isTextblock ? node : node.copy(flattenCells(node.content)));
  });
  return Fragment.from(nodes);
}

/** A slice of new content, opened no deeper than that content allows (unwrapping can make it shallower). */
const reopened = (content: Fragment, slice: Slice) => {
  const most = Slice.maxOpen(content);
  return new Slice(content, Math.min(slice.openStart, most.openStart), Math.min(slice.openEnd, most.openEnd));
};

type Trial = Transaction | "declined" | "unsafe";
/**
 * The table library's paste run on a private copy of the state without plugins, tidied by fixTables as the live
 * editor would. Never throws: "declined" when the library would not take the paste, "unsafe" when it throws or
 * would leave a table the native save refuses, else the transaction to replay on the live editor.
 */
function trialPaste(state: EditorState, event: ClipboardEvent, slice: Slice): Trial {
  try {
    const copy = EditorState.create({ doc: state.doc, selection: state.selection });
    let produced: Transaction | null = null;
    const trial = { state: copy, dispatch: (t: Transaction) => (produced = t) } as unknown as EditorView;
    if (!handlePaste(trial, event, slice)) return "declined";
    if (!produced) return "unsafe";
    const done = produced as Transaction;
    let after = copy.apply(done);
    const fix = fixTables(after);
    if (fix) after = after.apply(fix);
    return everyTableValid(after.doc) ? done : "unsafe";
  } catch {
    return "unsafe";
  }
}

/**
 * Pasting. Nothing here may throw: an exception that escapes a paste handler stops ProseMirror before it calls
 * preventDefault, and the browser then pastes its own way into the page (third review of T375: a nested table).
 * - transformPasted (every paste and drop): a pasted table the native save would refuse is repaired, and a table
 *   inside a pasted cell is unwrapped.
 * - handlePaste, with the caret or a cell selection in a table: a paste the library treats as cells is tried on a
 *   private copy and, when safe, replayed on the editor, so the library's paste never runs on the live editor. When
 *   it throws or would leave a refused table, the cells are tried again without spans; if that fails too the paste
 *   is taken and nothing changes. Any other paste has every table in it replaced by its cells' blocks, so a table
 *   never lands inside a cell and every word is kept.
 */
const tablePasteGuard = () =>
  new Plugin({
    props: {
      transformPasted: (slice) => {
        try {
          const content = repairFragment(slice.content);
          return content === slice.content ? slice : reopened(content, slice);
        } catch {
          return slice; // the safety net still repairs whatever lands
        }
      },
      handlePaste: (view, event, slice) => {
        try {
          view.dispatch(closeHistory(view.state.tr)); // a paste starts its own undo step (MY46b)
        } catch {
          // the paste still runs; it may only join the typing before it in one Undo
        }
        if (!isInTable(view.state)) return false;
        const before = view.state.doc;
        const refused = () => reportPaste({ ...emptyReport(), refused: true });
        try {
          let own = slice;
          if (!pastedCells(slice)) {
            const content = unwrapTables(slice.content);
            if (content !== slice.content) own = reopened(content, slice);
          }
          const result = trialPaste(view.state, event, own);
          if (result === "declined") {
            if (own === slice) return false; // no table in it: ProseMirror's own paste is safe
            const single = own.openStart === 0 && own.openEnd === 0 && own.content.childCount === 1 ? own.content.firstChild : null;
            const tr = single ? view.state.tr.replaceSelectionWith(single, false) : view.state.tr.replaceSelection(own);
            view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
            return true;
          }
          const chosen =
            result === "unsafe" ? trialPaste(view.state, event, new Slice(flattenCells(own.content), own.openStart, own.openEnd)) : result;
          if (chosen === "unsafe" || chosen === "declined") {
            refused();
            return true; // nothing can be pasted here safely: do nothing
          }
          const tr = view.state.tr;
          chosen.steps.forEach((step) => tr.step(step));
          tr.setSelection(Selection.fromJSON(tr.doc, chosen.selection.toJSON()));
          view.dispatch(tr);
          if (result === "unsafe" && hasSpan(own.content)) reportPaste({ ...emptyReport(), split: true });
          return true;
        } catch {
          // A listener can fail after the text has landed: only an untouched document was refused.
          if (view.state.doc === before) refused();
          return true; // taken, so the browser never pastes into the page
        }
      },
    },
  });

/**
 * The last line of defence: any transaction, from any path, that leaves a table the native save would refuse is
 * followed by a repair in the same step (and the same undo step). It comes after tableEditing so the library's
 * fixTables runs first.
 */
const tableSafetyNet = () =>
  new Plugin({
    appendTransaction: (transactions, _old, state) => {
      if (!transactions.some((t) => t.docChanged)) return null;
      // An exception here would escape the dispatch of a paste and let the browser paste into the page.
      try {
        return repairTables(state);
      } catch (error) {
        console.error("Table repair failed", error);
        return null;
      }
    },
  });

/**
 * The library's merge, made safe for saving. A merge across the full width leaves the rows below the first
 * as empty filler rows: those rows are removed and the rowspan shortened. Any merge whose result is still
 * not a valid table (a span over 50, a ragged grid) is refused, so the editor never makes a table the
 * native save would reject.
 */
function mergeCells(editorState: EditorState): Transaction | null {
  // Work on a private copy of the state: the editor's own state hands out one shared transaction,
  // and a refused merge must leave it untouched.
  const state = EditorState.create({ doc: editorState.doc, selection: editorState.selection, plugins: editorState.plugins });
  const sel = state.selection;
  if (!(sel instanceof CellSelection)) return null;
  let tr: Transaction | null = null;
  if (!pmMergeCells(state, (t) => (tr = t)) || !tr) return null;
  const merged = tr as Transaction;
  const tablePos = sel.$anchorCell.start(-1) - 1;
  const map = TableMap.get(sel.$anchorCell.node(-1));
  const start = sel.$anchorCell.start(-1);
  const rect = map.rectBetween(sel.$anchorCell.pos - start, sel.$headCell.pos - start);
  let table = merged.doc.nodeAt(tablePos);
  if (!table) return null;
  if (rect.left === 0 && rect.right === map.width && rect.bottom - rect.top > 1) {
    const rows: PMNode[] = [];
    table.forEach((row, _offset, r) => {
      if (r > rect.top && r < rect.bottom) return;
      if (r !== rect.top) return void rows.push(row);
      const cells: PMNode[] = [];
      row.forEach((cell) => cells.push(cell.type.create({ ...cell.attrs, rowspan: 1 }, cell.content, cell.marks)));
      rows.push(row.copy(Fragment.from(cells)));
    });
    const fixed = table.copy(Fragment.from(rows));
    merged.replaceWith(tablePos, tablePos + table.nodeSize, fixed);
    merged.setSelection(Selection.near(merged.doc.resolve(tablePos + 1)));
    table = fixed;
  }
  if (!tableIsValid(table)) return null;
  return merged;
}

export const tableExtensions = () => [
  TableRoles,
  Table.extend({
    onCreate() {
      // Content given when the editor is made never passes appendTransaction: repair a loaded table here.
      const repair = repairTables(this.editor.state);
      if (repair) this.editor.view.dispatch(repair.setMeta("addToHistory", false));
    },
    addCommands() {
      return {
        insertTable:
          ({ rows = 3, cols = 3, withHeaderRow = true } = {}) =>
          ({ state, tr, dispatch }) => {
            const r = Math.max(1, Math.min(50, Math.floor(rows)));
            const c = Math.max(1, Math.min(20, Math.floor(cols)));
            if (dispatch) {
              const table = createTable(state.schema, r, c, withHeaderRow);
              tr.replaceSelectionWith(table).scrollIntoView();
              let tablePos = -1;
              tr.doc.nodesBetween(Math.max(0, state.selection.from - 1), tr.doc.content.size, (node, pos) => {
                if (tablePos < 0 && node.type.name === "table") tablePos = pos;
                return tablePos < 0;
              });
              if (tablePos >= 0) tr.setSelection(TextSelection.near(tr.doc.resolve(tablePos + 3)));
            }
            return true;
          },
        addRowAfter: guarded(addRowAfter),
        deleteRow: guarded(deleteRow),
        addColumnAfter: guarded(addColumnAfter),
        deleteColumn: guarded(deleteColumn),
        // toggleHeaderRow in prosemirror-tables is a deprecated legacy variant
        // that toggles the caret's row; with the caret in a body row it would
        // create a second header row. Our command toggles the table's first
        // header row instead (modern toggleHeader("row") semantics), which
        // matches the editor's "Toggle header row" control.
        toggleHeaderRow: guarded(toggleHeader("row")),
        mergeCells:
          () =>
          ({ state, tr, dispatch }) => {
            const merged = mergeCells(state);
            if (!merged) return false;
            if (dispatch) {
              merged.steps.forEach((step) => tr.step(step));
              tr.setSelection(Selection.fromJSON(tr.doc, merged.selection.toJSON()));
            }
            return true;
          },
        splitCell: guarded(splitCell),
        deleteTable: guarded(deleteTable),
      };
    },
  }),
  TableRow,
  TableHeader,
  TableCell,
  TableKeys,
];
