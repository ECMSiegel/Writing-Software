import type { Inline } from "../document";
import type { TocEntry } from "../document/toc";
import type { Line } from "./geometry";

type Wrap = (
  runs: Inline[],
  lineSize?: number,
  lineSpacing?: number,
  firstIndent?: number,
  hanging?: boolean,
  leftIndent?: number,
  rightIndent?: number,
) => (Line & { room?: number })[];

/** The text a contents page needs drawn, so its glyphs can be embedded up front. */
export function contentsRuns(entries: TocEntry[], segment: (r: Inline) => Inline[]): Inline[] {
  return [
    ...segment({ text: "Contents", bold: true }),
    ...segment({ text: "0123456789. " }),
    ...entries.flatMap((e) => segment({ text: e.text })),
  ];
}

/**
 * Lines of the contents page: "Contents" centred, then one single-spaced entry per heading with dot leaders and its
 * page number at the right margin (Turabian student layout: level 2 indented half an inch, long titles hang).
 * An empty page string draws the entry without a number. The room kept for the number does not depend on the
 * numbers, so the page count of the contents never changes with them.
 */
export function contentsLines(
  entries: TocEntry[],
  numbers: string[],
  size: number,
  wrap: Wrap,
  measure: (r: Inline) => number,
  segment: (r: Inline) => Inline[],
): Line[] {
  const width = (runs: Inline[]) => runs.reduce((w, r) => w + measure(r), 0);
  const reserve = width(segment({ text: "0000" })) + 12;
  const out: Line[] = wrap(segment({ text: "Contents", bold: true }), size, 1).map((l) => ({ ...l, align: "center" }));
  out.push({ runs: [], height: size * 2, notes: [] });
  entries.forEach((entry, i) => {
    const lines = wrap(segment({ text: entry.text }), size, 1, 0, true, entry.level === 2 ? 36 : 0, reserve);
    const last = lines[lines.length - 1];
    const number = segment({ text: numbers[i] ?? "" });
    if (numbers[i] && last.room !== undefined) {
      const space = measure(segment({ text: " " })[0]);
      const dot = measure(segment({ text: "." })[0]);
      const left = last.room - width(last.runs) - width(number) - 2 * space;
      const count = Math.max(0, Math.floor(left / dot));
      // What is left after the dots is taken up by one space drawn at the size that fills it exactly.
      const rest = left - count * dot;
      last.runs = [
        ...last.runs,
        ...segment({ text: " " }),
        ...(count ? segment({ text: ".".repeat(count) }) : []),
        ...(rest > 0.01 ? segment({ text: " ", fontSize: (size * rest) / space }) : []),
        ...segment({ text: " " }),
        ...number,
      ];
    }
    out.push(...lines, { runs: [], height: 6, notes: [] });
  });
  return out;
}
