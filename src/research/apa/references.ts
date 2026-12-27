// The order of the References list under APA. The engine gives the entries in APA order; this puts them in the
// order the writer chose (author, first citation, or kind). Manual full/short citations are never used.
import type { Project } from "../../model";
import type { CitationPart } from "../chicago/types";
import { arrangeSources, type BibliographyItem } from "../bibliography";
import type { DocumentSettings } from "../types";
import type { ApaFormatted, ApaInput } from "./types";

/** What stands where the list of sources has no entry: how they come here, or under APA that the list is not ready. */
export function emptyListText(asked: ApaInput | undefined, apa: ApaFormatted | undefined): string {
  // An answer with no entry is finished all the same.
  if (!asked?.listIds.length || (apa && !apa.failed)) return "Sources cited in footnotes appear here.";
  return apa?.failed ? `The references could not be formatted: ${apa.failed}` : "The references are being formatted.";
}

/** What a preview shows for this source's reference entry; undefined when the answer is not about this source. */
export function referencePreview(apa: ApaFormatted | undefined, sourceId: string | undefined): CitationPart[] | undefined {
  if (!apa || !sourceId) return undefined;
  return apa.references.find((entry) => entry.id === sourceId)?.parts
    ?? (apa.textOnly?.includes(sourceId) ? [{ text: "Cited in the text only." }] : undefined);
}

export function orderReferences(
  project: Pick<Project, "order" | "entries" | "research">,
  settings: Pick<DocumentSettings, "bibliographyOrder" | "bibliographyScope"> | undefined,
  apa: ApaFormatted | undefined,
): BibliographyItem[] {
  return arrangeSources(apa?.references ?? [], project, settings?.bibliographyOrder ?? "author");
}
