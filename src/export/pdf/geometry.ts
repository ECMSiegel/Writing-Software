import type { Inline, ImageBlockData } from "../document";

export type Line = {
  runs: Inline[];
  height: number;
  notes: number[];
  align?: string;
  indent?: number;
  image?: ImageBlockData;
  row?: {
    colWidth: number;
    cells: { items: Line[] }[];
  };
};

// Fills pages top to bottom; a line that would push its footnotes off the page starts the next one.
export function paginate(
  lines: (Line | "break")[],
  noteHeight: (ids: number[]) => number,
  height: number,
) {
  const pages: { lines: Line[]; notes: number[] }[] = [];
  let current = { lines: [] as Line[], notes: [] as number[] };
  let used = 0;
  const drawn = new Set<number>();
  for (const line of lines) {
    if (line === "break") {
      if (current.lines.length) {
        current.notes.forEach((n) => drawn.add(n));
        pages.push(current);
        current = { lines: [], notes: [] };
        used = 0;
      }
      continue;
    }
    const add = [...new Set(line.notes)].filter(
      (n) => !drawn.has(n) && !current.notes.includes(n),
    );
    let ids = [...current.notes, ...add];
    if (line.height + noteHeight(add) > height)
      throw new Error(
        "A footnote is too long to fit on one PDF page. Export DOCX for flowing footnotes.",
      );
    if (used + line.height + noteHeight(ids) > height && current.lines.length) {
      current.notes.forEach((n) => drawn.add(n));
      pages.push(current);
      current = { lines: [], notes: [] };
      used = 0;
      ids = add;
    }
    current.lines.push(line);
    current.notes = ids;
    used += line.height;
  }
  if (current.lines.length || !pages.length) pages.push(current);
  return pages;
}
