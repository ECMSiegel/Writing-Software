export const sourceKinds = ["book", "journal", "website", "chapter", "thesis", "report", "conference", "newspaper", "interview", "media", "other"] as const;
export type SourceCreator = { role: string; given?: string; family?: string; literal?: string; suffix?: string };
export type Source = {
  id: string;
  kind: typeof sourceKinds[number];
  title: string;
  shortTitle?: string;
  cslId?: string;
  edition?: string;
  creators?: SourceCreator[];
  /** Original imported fields, kept as data and never spread into a model object. */
  cslData?: Record<string, unknown>;
  container?: string;
  institution?: string;
  event?: string;
  publishedDate?: string;
  manualFull?: string;
  manualShort?: string;
  manualBibliography?: string;
  /** One author per line, in natural given-name family-name order. */
  authors: string[];
  publisher?: string;
  year?: string;
  journal?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  url?: string;
  doi?: string;
  accessed?: string;
  website?: string;
  isbn?: string;
  /** Where a citation lookup found this record, e.g. "Found on Crossref". */
  lookupNote?: string;
  /** One attached PDF: bytes live in the project's asset store under assetId. */
  pdf?: { assetId: string; name: string; byteLength: number };
  /** A saved copy of the web page this source came from; bytes live in the asset store under assetId. */
  snapshot?: { assetId: string; fetchedAt: string };
};
export type ResearchNote = {
  id: string;
  kind: "quote" | "paraphrase" | "personal";
  text: string;
  sourceId?: string;
  locator?: string;
};
export type NoteForm = "auto" | "full" | "short";
export type Footnote = {
  id: string;
  text: string;
  sourceId?: string;
  locator?: string;
  shortened?: boolean;
  form?: NoteForm;
};
/** Opt-in repeat-citation rules. Absent keeps the legacy autoShortNotes behavior. */
export type CitationPolicy = {
  /** "section" restarts first full citations at each manuscript entry. */
  scope: "manuscript" | "section";
  repeats: "short" | "ibid";
};
export type ResolvedNoteForm = "full" | "short" | "ibid";
/** A PDF kept in Research without a source. Bytes live in the project's asset store under assetId. */
export type ResearchPdf = { id: string; name: string; assetId: string; byteLength: number };
export type ResearchData = {
  sources: Source[];
  notes: ResearchNote[];
  footnotes: Footnote[];
  pdfs?: ResearchPdf[];
  autoShortNotes?: boolean;
  citationPolicy?: CitationPolicy;
};
export type PageNumberPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";
export const pageNumberPositionOptions: { value: PageNumberPosition; label: string }[] = [
  { value: "top-left", label: "Top left" },
  { value: "top-center", label: "Top center" },
  { value: "top-right", label: "Top right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-center", label: "Bottom center" },
  { value: "bottom-right", label: "Bottom right" },
];
export type DocumentSettings = {
  /** The EXPORT typeface (Word and PDF). The editor follows it only until `screenFont` is set. */
  font: "serif" | "sans" | "mono" | (string & {});
  /** The typeface shown in the editor. Absent: the editor follows `font` as it always has. Never exported. */
  screenFont?: "serif" | "sans" | "mono" | (string & {});
  fontSize: number;
  lineSpacing: number;
  marginInches: number;
  firstLineIndent: boolean;
  bibliography: boolean;
  pageNumbers: boolean;
  pageNumberPosition?: PageNumberPosition;
  /** Running line drawn before the page number in the same corner ("Lastname"). */
  pageHeaderText?: string;
  /** Page one shows no page header or number (page two still reads 2). */
  pageFirstDifferent?: boolean;
  bibliographyOrder?: "author" | "cited" | "type";
  bibliographyScope?: "cited" | "all";
  /** Margins in inches. */
  margins?: { top: number; right: number; bottom: number; left: number };
  pageFooterText?: string;
  pageNumberStyle?: "n" | "n-of-total";
  /** Id of the first body section; everything before it is front matter. */
  frontMatterEnd?: string;
  notes?: "foot" | "end";
  noteNumbering?: "continuous" | "per-section";
  toc?: boolean;
  hyphenate?: boolean;
  paragraphLook?: "indent" | "space";
};
export const defaultDocumentSettings: DocumentSettings = {
  font: "serif",
  fontSize: 12,
  lineSpacing: 2,
  marginInches: 1,
  firstLineIndent: true,
  bibliography: true,
  pageNumbers: true,
};
export const emptyResearch = (): ResearchData => ({
  sources: [],
  notes: [],
  footnotes: [],
  autoShortNotes: true,
});
