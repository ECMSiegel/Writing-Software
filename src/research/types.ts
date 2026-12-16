export const sourceKinds = ["book", "journal", "website", "chapter", "thesis", "report", "conference", "newspaper", "interview", "media", "other"] as const;
/** The roles the source form offers. `SourceCreator.role` stays a free string: older files and imports use other words. */
export const creatorRoles = ["author", "editor", "translator", "interviewer", "host", "director", "producer", "composer"] as const;
export type SourceCreator = {
  role: string;
  given?: string;
  family?: string;
  literal?: string;
  suffix?: string;
  /** A group author (its name is in `literal`). */
  organization?: boolean;
  /** Short form of a group name. Used by APA; Chicago ignores it. */
  abbreviation?: string;
};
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
  /** Article or e-locator number used instead of pages ("e0457"). */
  articleNumber?: string;
  /** Report or series number ("21-04"). */
  reportNumber?: string;
  /** The description of the work, as printed: "PhD diss.", "master's thesis", "unpublished manuscript". */
  genre?: string;
  /** "audio", "video", "film", "podcast" or other text. */
  medium?: string;
  /** "37:58" or "9 min., 15 sec.". */
  duration?: string;
  /** Database or repository name ("ProQuest"). */
  archive?: string;
  /** Record or box id inside the archive. */
  archiveLocation?: string;
  /** Not published: a thesis with no database, an interview the writer did, a manuscript. */
  unpublished?: boolean;
  /** Where a meeting, talk or interview took place. */
  eventPlace?: string;
  /** Date of the event: yyyy, yyyy-mm or yyyy-mm-dd. */
  eventDate?: string;
  /** Newspaper section or page label. */
  section?: string;
  /** Absent means "newspaper". */
  periodicalKind?: "newspaper" | "magazine";
  /** "in press", "forthcoming", "ahead of print". */
  status?: string;
  /** First publication year or date of a reprint or translation. */
  originalDate?: string;
  /** Podcast or series season. */
  season?: string;
  /** Podcast or series episode. */
  episode?: string;
  /** The web page changes over time. */
  changesOverTime?: boolean;
  /** Zotero no longer lists this item; the source is kept. Set only by the Zotero refresh. */
  notInZotero?: boolean;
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
  /** What the locator counts: "page", "paragraph", "chapter", "timestamp". */
  locatorLabel?: string;
  /** APA only: show the citation as "Author (year)" in the sentence. Absent or false means "(Author, year)". */
  narrative?: boolean;
  /** Set by switching to APA on every mark of a citation it moved, so switching back undoes exactly that (AP-24). Absent: nothing to move back. */
  apaMove?: ApaMove;
};
/** What the switch to APA did around one in-text citation: the punctuation it put after the citation, the closing quote mark it hopped, the space it added before it, and how many marks the citation had. */
export type ApaMove = { punctuation: "." | "," | ";" | ":"; quote?: "\"" | "”"; space?: true; marks: number };
/** Opt-in repeat-citation rules. Absent keeps the legacy autoShortNotes behavior. */
export type CitationPolicy = {
  /** "section" restarts first full citations at each manuscript entry. */
  scope: "manuscript" | "section";
  repeats: "short" | "ibid";
};
export type ResolvedNoteForm = "full" | "short" | "ibid";
/** A PDF kept in Research without a source. Bytes live in the project's asset store under assetId. */
export type ResearchPdf = { id: string; name: string; assetId: string; byteLength: number };
/** A highlight made on a PDF in the viewer. Nothing is written into the PDF; this record finds the text again (see src/research/pdf/highlights.ts). */
export type PdfHighlight = {
  id: string;
  /** NORMALISER_VERSION the offsets were made with. */
  v: number;
  /** The PDF's content id (what makes it the same PDF). */
  assetId: string;
  /** Source id or research.pdfs id when made; a hint only. */
  holderId: string;
  /** 0-based page index. */
  page: number;
  /** Offsets in the page's `joined` normalised text; `end` is exclusive. */
  start: number;
  end: number;
  /** `joined.text.slice(start, end)`, kept even if the PDF is absent. */
  text: string;
  /** Up to 30 characters of `joined` text before `start` and after `end`. */
  before: string;
  after: string;
  /** [x, y, w, h] as fractions of the page, origin top left; a cache only. */
  rects: [number, number, number, number][];
  /** ISO date-time. */
  createdAt: string;
};
export type ResearchData = {
  sources: Source[];
  notes: ResearchNote[];
  footnotes: Footnote[];
  pdfs?: ResearchPdf[];
  /** Highlights made on PDFs, for every PDF of the project. Optional; an older build keeps them untouched. */
  highlights?: PdfHighlight[];
  autoShortNotes?: boolean;
  citationPolicy?: CitationPolicy;
  /** The citation style of this project; absent means Chicago. */
  citationStyle?: "chicago" | "apa";
  /** The Zotero library version of the last applied refresh. */
  zoteroVersion?: number;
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
  { value: "top-center", label: "Top centre" },
  { value: "top-right", label: "Top right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-center", label: "Bottom centre" },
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
  /** Section titles in exports; absent means on. */
  sectionHeadings?: boolean;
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
