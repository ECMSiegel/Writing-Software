import type { Inline, ImageBlockData } from "../document";

export type Line = {
  runs: Inline[];
  height: number;
  notes: number[];
  align?: string;
  indent?: number;
  image?: ImageBlockData;
  /** Keep on the same page as the next line (a captioned image and its caption). */
  keepNext?: boolean;
  /** A table row, or a block of rows joined by merged cells; `top`/`height` place each cell inside it. */
  row?: {
    colWidths: number[];
    cells: { items: Line[]; col: number; span: number; top: number; height: number }[];
    table: number;
    header: boolean;
  };
};

/** "break": a page break of the writer's; two in a row make a blank page. "new page": the export's own, never a second one. */
export type Flow = Line | "break" | "new page";

// Fills pages top to bottom; a line that would push its footnotes off the page starts the next one.
export function paginate(
  lines: Flow[],
  noteHeight: (ids: number[]) => number,
  height: number,
) {
  const pages: { lines: Line[]; notes: number[] }[] = [];
  let current = { lines: [] as Line[], notes: [] as number[] };
  let used = 0;
  // Blank pages that wait for the next line: breaks with nothing after them make no page.
  let blank = 0;
  const drawn = new Set<number>();
  const headers = new Map<number, Line[]>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (typeof line === "string") {
      if (line === "break" && lines[i - 1] === "break") blank++;
      if (current.lines.length) {
        current.notes.forEach((n) => drawn.add(n));
        pages.push(current);
        current = { lines: [], notes: [] };
        used = 0;
      }
      continue;
    }
    for (; blank; blank--) pages.push({ lines: [], notes: [] });
    const add = [...new Set(line.notes)].filter(
      (n) => !drawn.has(n) && !current.notes.includes(n),
    );
    let ids = [...current.notes, ...add];
    if (line.height + noteHeight(add) > height)
      throw new Error(
        "A footnote is too long to fit on one PDF page. Export DOCX for flowing footnotes.",
      );
    if (line.row?.header) headers.set(line.row.table, [...(headers.get(line.row.table) ?? []), line]);
    // A keepNext line needs room for the next line too, or both move on (never off an empty page).
    const next = line.keepNext ? lines[i + 1] : undefined;
    const extra = next && typeof next !== "string" ? next.height : 0;
    if (used + line.height + extra + noteHeight(ids) > height && current.lines.length) {
      const before = current.lines.at(-1);
      current.notes.forEach((n) => drawn.add(n));
      pages.push(current);
      current = { lines: [], notes: [] };
      used = 0;
      ids = add;
      // A table that carries on to the next page starts it with its header row again.
      const repeat = line.row && !line.row.header && before?.row?.table === line.row.table ? headers.get(line.row.table) : undefined;
      const repeatHeight = repeat?.reduce((sum, l) => sum + l.height, 0) ?? 0;
      if (repeat && repeatHeight + line.height + noteHeight(ids) <= height) {
        current.lines.push(...repeat.map((l) => ({ ...l, notes: [] })));
        used = repeatHeight;
      }
    }
    current.lines.push(line);
    current.notes = ids;
    used += line.height;
  }
  if (current.lines.length || !pages.length) pages.push(current);
  return pages;
}
