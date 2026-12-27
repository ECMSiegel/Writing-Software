// Tables as page units. Each
// row of a table is one unit (depth 1), so a table that reaches the bottom of a
// page continues on the next page between two rows. A row is never cut and the
// walker never enters a cell: a cell may hold lists, quotes and code blocks, and
// they stay inside their row. The rows a merged cell
// ties together are one unit (a "group": the smallest run of rows that no
// `rowspan` cell reaches out of), so a break falls only before the first row or
// after the last row of a group. The break before a row is a
// `tr.page-spacer > td[colspan]` in the `tbody`, a sibling of the row (it carries
// `row` below); the break before the first row is the ordinary spacer before
// the table. The leading rows made only
// of header cells are `heading` units (they keep with the next row) and every
// later row carries `repeat`: the page that row starts shows a copy of the
// header rows first (drawn by `buildSpacers`).
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TableMap } from "@tiptap/pm/tables";
import { repeatedHeaderRows } from "../export/document/tables";
import type { BlockBox } from "./pagePlanner";
import type { UnitCollector } from "./pageUnits";

/**
 * The rows a continued table shows again, by the rule the PDF uses (`repeatedHeaderRows`); 0 when that is every row
 * (nothing is left to continue).
 */
export function headerRowCount(table: ProseMirrorNode) {
  const groups = rowGroups(table).map(([from, to]): [number, number] => [from, to + 1]);
  const count = repeatedHeaderRows(groups, (i) => {
    const row = table.child(i);
    let all = row.childCount > 0;
    row.forEach((cell) => {
      if (cell.type.name !== "tableHeader") all = false;
    });
    return all;
  });
  return count >= table.childCount ? 0 : count;
}

/** The number of columns the table's first row covers. */
function columnsOf(table: ProseMirrorNode) {
  let columns = 0;
  table.firstChild?.forEach((cell) => {
    columns += Number(cell.attrs.colspan) || 1;
  });
  return columns;
}

/**
 * The runs of rows no merged cell reaches out of, as [first row, last row] (0-based). A cell's rows are read
 * from `TableMap` (the table's own grid, which also honours a rowspan that starts in the middle of a row).
 */
function rowGroups(table: ProseMirrorNode): [number, number][] {
  const { map, width, height } = TableMap.get(table);
  const top = new Map<number, number>();
  const bottom = new Map<number, number>();
  for (let r = 0; r < height; r++)
    for (let c = 0; c < width; c++) {
      const cell = map[r * width + c];
      if (!cell) continue; // 0 is no cell: the empty place a short row leaves
      if (!top.has(cell)) top.set(cell, r);
      bottom.set(cell, r + 1);
    }
  const groups: [number, number][] = [];
  let start = 0;
  let reach = 1;
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const cell = map[r * width + c];
      if (top.get(cell) === r) reach = Math.max(reach, bottom.get(cell)!);
    }
    if (r + 1 >= reach) {
      groups.push([start, r]);
      start = r + 1;
      reach = start + 1;
    }
  }
  return groups;
}

/** The height of rows `from` to `to` together, in unzoomed px. */
function heightOf(rowDom: (index: number) => unknown, from: number, to: number, scale: number) {
  let height = 0;
  for (let i = from; i <= to; i++) {
    const el = rowDom(i);
    if (el instanceof HTMLElement) height += el.getBoundingClientRect().height / scale;
  }
  return height;
}

/** The gap between the table's last row and the foot of its box, in unzoomed px. */
const boxedGap = (box: HTMLElement, last: unknown, scale: number) =>
  last instanceof HTMLElement ? Math.max(0, (box.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom) / scale) : 0;

export const collectTable: UnitCollector = (node, offset, dom, depth, ctx, api) => {
  const columns = columnsOf(node);
  if (!columns) return false;
  // One unit per group of tied rows. The unit's element is the group's first row; its height is the rows'
  // together (a break is never drawn inside a group, so no spacer row lies between them).
  const rows: { node: ProseMirrorNode; offset: number }[] = [];
  node.forEach((row, at) => rows.push({ node: row, offset: offset + 1 + at }));
  const groups = rowGroups(node);
  const rowDom = (index: number) => ctx.view.nodeDOM(rows[index].offset);
  const header = headerRowCount(node);
  const repeat = header ? { pos: rows[0].offset, height: heightOf(rowDom, 0, header - 1, ctx.scale) } : undefined;
  groups.forEach(([from, to], index) => {
    const first = rowDom(from);
    if (!(first instanceof HTMLElement)) return;
    const extra: Partial<BlockBox> = index > 0 ? { row: { columns } } : {};
    if (header) {
      if (to < header) extra.heading = true;
      else if (repeat) extra.repeat = repeat;
    }
    if (to > from) {
      extra.height = heightOf(rowDom, from, to, ctx.scale);
      // The planner reads a unit's bottom margin from the gap below the unit's element; for a group that
      // element is its first row, so say it here: none inside the table, the table's own below its last group.
      extra.mb = 0;
      if (index === groups.length - 1) {
        const last = rowDom(to);
        // A table that ends a quote or a list item: the spacer stands after the outermost of them.
        let box: Element = dom;
        while (!box.nextElementSibling && box.parentElement && box.parentElement !== ctx.surface) box = box.parentElement;
        const after = box.nextElementSibling;
        if (last instanceof HTMLElement && after?.classList.contains("page-spacer") && !(after as HTMLElement).dataset.inline) {
          const gap = (after.getBoundingClientRect().top - last.getBoundingClientRect().bottom) / ctx.scale;
          if (gap >= 0) extra.mb = gap;
        }
      }
    }
    if (index === groups.length - 1) extra.boxed = boxedGap(dom, rowDom(to), ctx.scale);
    api.leaf(rows[from].node, rows[from].offset, first, depth + 1, extra);
  });
  return true;
};
