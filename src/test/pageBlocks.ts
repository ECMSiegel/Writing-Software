import type { BlockBox, NoteRef } from "../editor/pagePlanner";

// Letter page at 100%: 1056 px tall, 96 px margins, 32 px gap (text 864 px tall).
export const geometry = { pageHeight: 1056, gap: 32, margin: 96, reserve: 0 };
export const content = 864;
export const lh = 24;

type Spec = { h?: number; lines?: number; heading?: boolean; pageBreak?: boolean; notes?: NoteRef[] };
/** Lays blocks out continuously (no spacers) with 16 px collapsed margins. */
export function blocks(specs: Spec[]): BlockBox[] {
  let y = 16;
  return specs.map((spec, i) => {
    const h = spec.lines ? spec.lines * lh : spec.h!;
    const box: BlockBox = {
      pos: i * 10,
      top: y,
      height: h,
      mt: 16,
      mb: 16,
      spacer: false,
      pageBreak: !!spec.pageBreak,
      heading: !!spec.heading,
      lines: spec.lines
        ? () => Array.from({ length: spec.lines! }, (_, k) => k * lh)
        : undefined,
      ...(spec.notes && { notes: spec.notes }),
    };
    y += h + 16;
    return box;
  });
}
