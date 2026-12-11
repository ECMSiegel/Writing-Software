// The engine input for a preview of one source: no paper around it, so no a/b letters and no neighbours.
import type { Footnote, Source } from "../types";
import type { ApaCite, ApaInput } from "./types";

/** One citation of the source the way a footnote record holds it. */
export function citeOfFootnote(note: Pick<Footnote, "locator" | "narrative" | "locatorLabel">, sourceId: string): ApaCite {
  const cite: ApaCite = { sourceId, locator: note.locator ?? "", narrative: note.narrative === true };
  if (note.locatorLabel) cite.locatorLabel = note.locatorLabel;
  return cite;
}

/** Each mark is its own cluster (an in-text citation); a mark with `note` is a note that carries the source. */
export function previewInput(source: Source, marks: { id: string; cite: ApaCite; note?: boolean }[]): ApaInput {
  return {
    sources: [source],
    listIds: [source.id],
    clusters: marks.filter((mark) => !mark.note).map((mark) => ({ ids: [mark.id], cites: [mark.cite] })),
    noteCites: marks.filter((mark) => mark.note).map((mark) => ({ id: mark.id, cite: mark.cite })),
  };
}
