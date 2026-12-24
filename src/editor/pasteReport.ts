/**
 * What a paste could not bring along, and the words that say so. Imports nothing, so the table guard can report
 * from inside a paste handler. Whoever runs a paste sets the reporter for that one paste and shows the notice.
 */
export type PasteReport = {
  comments: number;
  pictures: number;
  footnotes: number;
  other: number;
  refused: boolean;
  split: boolean;
};

export const emptyReport = (): PasteReport => ({
  comments: 0,
  pictures: 0,
  footnotes: 0,
  other: 0,
  refused: false,
  split: false,
});

export const mergeReports = (a: PasteReport, b: PasteReport): PasteReport => ({
  comments: a.comments + b.comments,
  pictures: a.pictures + b.pictures,
  footnotes: a.footnotes + b.footnotes,
  other: a.other + b.other,
  refused: a.refused || b.refused,
  split: a.split || b.split,
});

export const isEmpty = (r: PasteReport): boolean =>
  !r.refused && !r.split && !r.comments && !r.pictures && !r.footnotes && !r.other;

/** The corner note, or null when nothing was lost or split. `pasted` is false when none of the paste reached the page. */
export function pasteNotice(r: PasteReport, pasted = true): string | null {
  if (r.refused) return "Nothing was pasted. This part of the table couldn't take it.";
  const parts = (
    [
      [r.comments, "comment"],
      [r.pictures, "picture"],
      [r.footnotes, "footnote"],
      [r.other, "other thing"],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, word]) => `${count} ${word}${count === 1 ? "" : "s"}`);
  if (!parts.length && !r.split) return null;
  const bits: string[] = [pasted || r.split ? "Pasted." : "Nothing was pasted."];
  if (r.split) bits.push("Merged cells were split to fit.");
  if (parts.length) {
    const last = parts.pop();
    bits.push(`${parts.length ? `${parts.join(", ")} and ${last}` : last} couldn't come along.`);
  }
  return bits.join(" ");
}

let reporter: ((r: PasteReport) => void) | null = null;

export function setPasteReporter(fn: ((r: PasteReport) => void) | null): void {
  reporter = fn;
}

/** Never throws: it is called inside paste handlers, where an exception lets the browser paste into the page. */
export function reportPaste(r: PasteReport): void {
  try {
    reporter?.(r);
  } catch (error) {
    console.error("Paste report failed", error);
  }
}
