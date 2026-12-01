import type { JSONContent } from "@tiptap/react";
import type { Block } from "./index";

export const cellPadding = 6;

// A table block; each cell's content is read back through `visit`.
export function tableBlock(
  node: JSONContent,
  maxWidth: number,
  out: Block[],
  visit: (
    node: JSONContent,
    prefix?: string,
    list?: undefined,
    out?: Block[],
    maxWidth?: number,
  ) => void,
) {
    const rows = node.content ?? [];
    const columns = Math.max(1, ...rows.map((r) => (r.content ?? []).length));
    const cellWidth = maxWidth / columns - cellPadding * 2;
    out.push({
      kind: "table",
      runs: [],
      table: {
        columns,
        rows: rows.map((row) =>
          (row.content ?? []).map((cell) => {
            const cellBlocks: Block[] = [];
            (cell.content ?? []).forEach((n) =>
              visit(n, "", undefined, cellBlocks, cellWidth),
            );
            return { header: cell.type === "tableHeader", blocks: cellBlocks };
          }),
        ),
      },
    });
}
