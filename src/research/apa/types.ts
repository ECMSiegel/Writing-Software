import type { CitationPart } from "../chicago/types";
import type { Source } from "../types";

/** One citation of a source: what the writer typed after the source, and whether it reads "Author (year)". */
export type ApaCite = {
  sourceId: string;
  locator: string;
  narrative: boolean;
  /** What the locator counts ("page", "paragraph", "chapter", "timestamp"), from `Footnote.locatorLabel`. */
  locatorLabel?: string;
};

/** Everything the engine needs to format a paper in one call. */
export type ApaInput = {
  sources: Source[];
  /** Sources that get a reference entry. */
  listIds: string[];
  /** In-text citations in document order; marks that touch form one cluster. `ids` are the footnote ids of the marks. */
  clusters: { ids: string[]; cites: ApaCite[] }[];
  /** Footnotes that hold both text and a source: their parenthetical goes at the end of the note. */
  noteCites: { id: string; cite: ApaCite }[];
};

export type ApaFormatted = {
  key: string;
  /** In-text text by footnote id. The first mark of a cluster holds the whole cluster; later marks hold `[]`. */
  inText: Record<string, CitationPart[]>;
  inNote: Record<string, CitationPart[]>;
  references: { id: string; parts: CitationPart[]; text: string }[];
  /** Sources of the input that have no reference entry: they are cited in the text only. */
  textOnly?: string[];
  /** Set when the engine threw: the message. The maps are then empty. */
  failed?: string;
};

export type CslName = { family?: string; given?: string; literal?: string; suffix?: string; "comma-suffix"?: boolean };
export type CslDate = { "date-parts": number[][] } | { literal: string };
/** The subset of CSL-JSON the mapper writes. */
export type CslItem = {
  id: string;
  type: string;
  title: string;
  "title-short"?: string;
  author?: CslName[];
  editor?: CslName[];
  translator?: CslName[];
  interviewer?: CslName[];
  director?: CslName[];
  host?: CslName[];
  producer?: CslName[];
  composer?: CslName[];
  "container-title"?: string;
  publisher?: string;
  edition?: string;
  "event-title"?: string;
  "event-place"?: string;
  "event-date"?: CslDate;
  issued?: CslDate;
  "original-date"?: CslDate;
  accessed?: CslDate;
  volume?: string;
  issue?: string;
  page?: string;
  number?: string;
  DOI?: string;
  URL?: string;
  ISBN?: string;
  genre?: string;
  medium?: string;
  archive?: string;
  archive_location?: string;
  section?: string;
  status?: string;
  "collection-number"?: string;
};

/** The cache key of one input: equal keys mean the same formatting. */
export function apaInputKey(input: ApaInput): string {
  return JSON.stringify(input);
}
