import { getSchema, type JSONContent } from "@tiptap/react";
import { documentExtensions } from "./editor/extensions";
import { MAX_PAGE_GAP, type PageLayout } from "./editor/formatting";
import type { ResearchData, DocumentSettings } from "./research/types";
import { sourceKinds, emptyResearch } from "./research/types";
import { isSwatch, type Swatch } from "./appearance";
import { tableIsValid } from "./editor/tables";
import { safeFontFamily, safeFontSize } from "./fontValues";
const documentSchema = getSchema(documentExtensions());
export type Entry = {
  id: string;
  kind: "section" | "fragment";
  title: string;
  content: JSONContent;
  contentRevision?: number;
  text: string;
  updatedAt: string;
  synopsis?: string;
  draftStatus?: "notes" | "draft" | "revised";
  tags?: string[];
  /** Id of the custom top-level section (Project.groups) holding this section; absent or
      unknown = Manuscript (src/organization/groups.ts). Additive metadata. */
  group?: string;
  uses?: { projectId: string; sectionId: string; date: string }[];
  origin: {
    sectionId: string;
    sectionTitle: string;
    from: number;
    to: number;
    context: string;
    removedAt: string;
  } | null;
};
export type Project = {
  id: string;
  /** Original project id retained when a copy receives a new id. */
  originId?: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  order: string[];
  entries: Entry[];
  research?: ResearchData;
  /** Per-project owner settings, keyed by setting id (additive). */
  settings?: Record<string, unknown>;
  /** Order of the bottom sidebar rows for this project (additive). */
  bottomOrder?: string[];
  documentSettings?: Partial<DocumentSettings>;
  templateId?: string;
  pageLayout?: PageLayout;
  sidebarOrder?: string[];
  /** Bottom sidebar features switched off for this project; additive metadata. */
  sidebarHidden?: string[];
  /** Custom top-level sidebar sections beside Manuscript; additive metadata. */
  groups?: { id: string; title: string; /** Sidebar icon colour in the Color palette; unset = Manuscript's. */ colour?: Swatch }[];
  /** Owner's names for the built-in headings ("manuscript" | "fragments" | "research"). */
  groupTitles?: Record<string, string>;
  /** Per-project icon colours of the built-in headers; unset = the app-wide legacy value. */
  headerColours?: { manuscript?: Swatch; fragments?: Swatch; research?: Swatch };
  annotations?: Annotation[];
  goals?: { totalWords?: number; dailyWords?: number; deadline?: string; scope?: "manuscript" | "manuscript-and-fragments"; dayMode?: "local" | "utc" };
};
export function projectOrigin(p: Project): string {
  return p.originId ?? p.id;
}
export type CommentAnchor = {
  version: 1;
  from: number;
  to: number;
  entryRevision: number;
  prefix: string;
  suffix: string;
  status: "attached" | "detached" | "ambiguous";
  /** Deleted words leave a detached point at their former position. */
  lost?: true;
};
export type Annotation = {
  id: string;
  entryId: string;
  quote: string;
  text: string;
  resolved: boolean;
  createdAt: string;
  /** "task" only in what was saved before 0.8.0: it reads as a comment, and nothing writes it. */
  kind: "comment" | "task";
  anchor?: CommentAnchor;
};
export type Summary = Pick<Project, "id" | "title" | "updatedAt"> & {
  createdAt?: string;
  wordCount?: number;
  sectionCount?: number;
  /** The stored revision and `projectOrigin`, as the web home lists them; elsewhere they take a read of the project. */
  revision?: number;
  originId?: string;
};
export type Version = { id: string; name: string; createdAt: string };
export const now = () => new Date().toISOString();
export const emptyDoc = (): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph" }],
});
export function entry(kind: Entry["kind"], title: string): Entry {
  return {
    id: crypto.randomUUID(),
    kind,
    title,
    content: emptyDoc(),
    text: "",
    updatedAt: now(),
    origin: null,
  };
}
export function newProject(title: string): Project {
  const first = entry("section", "Opening");
  return {
    id: crypto.randomUUID(),
    title,
    createdAt: now(),
    updatedAt: now(),
    revision: 1,
    order: [first.id],
    entries: [first],
    research: emptyResearch(),
    // The Contents row starts off (owner, 2026-12-30): Settings > Appearance > Sidebar shows it.
    sidebarHidden: ["contents"],
  };
}
export function isValidGoalDeadline(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const timestamp = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}
export const words = (text: string) =>
  text.trim() ? text.trim().split(/\s+/u).length : 0;
// Entries are immutable, so unchanged entries keep their count between keystrokes.
const wordCounts = new WeakMap<Entry, number>();
export function entryWords(e: Entry): number {
  let n = wordCounts.get(e);
  if (n === undefined) wordCounts.set(e, (n = words(e.text)));
  return n;
}
export function textOf(node: JSONContent): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "image") return (node.attrs?.alt as string) ?? "";
  const sep =
    node.type === "tableRow"
      ? " "
      : node.type === "doc" ||
        node.type === "bulletList" ||
        node.type === "orderedList" ||
        node.type === "blockquote" ||
        node.type === "listItem" ||
        node.type === "table" ||
        node.type === "tableCell" ||
        node.type === "tableHeader"
        ? "\n"
        : "";
  return (node.content ?? []).map(textOf).join(sep);
}
export function validateProject(value: unknown): asserts value is Project {
  const p = value as Project;
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (
    !p ||
    !uuid.test(p.id) ||
    (p.originId !== undefined && (typeof p.originId !== "string" || !p.originId || p.originId.length > 200)) ||
    typeof p.title !== "string" ||
    !p.title.trim() ||
    !Number.isSafeInteger(p.revision) ||
    p.revision < 1 ||
    !Array.isArray(p.entries) ||
    !Array.isArray(p.order) ||
    typeof p.createdAt !== "string" ||
    typeof p.updatedAt !== "string"
  )
    throw new Error("This is not a valid Writing Software project.");
  if (p.goals !== undefined) {
    const goals = p.goals;
    if (!goals || typeof goals !== "object" || Array.isArray(goals))
      throw new Error("Invalid writing goals");
    if (goals.scope !== undefined && !["manuscript", "manuscript-and-fragments"].includes(goals.scope))
      throw new Error("Invalid writing goal scope");
    if (goals.dayMode !== undefined && !["local", "utc"].includes(goals.dayMode))
      throw new Error("Invalid writing goal day mode");
    for (const value of [goals.totalWords, goals.dailyWords])
      if (value !== undefined && (!Number.isSafeInteger(value) || value <= 0))
        throw new Error("Invalid writing goals");
    if (goals.deadline !== undefined) {
      if (!isValidGoalDeadline(goals.deadline))
        throw new Error("Invalid writing goals");
    }
  }
  // Every field below is optional; a project without them validates as before.
  if (p.settings !== undefined && (!p.settings || typeof p.settings !== "object" || Array.isArray(p.settings)))
    throw new Error("Invalid project settings.");
  if (p.bottomOrder !== undefined && (!Array.isArray(p.bottomOrder) || p.bottomOrder.some((id) => typeof id !== "string")))
    throw new Error("Invalid sidebar order.");
  if (p.documentSettings !== undefined) {
    const d = p.documentSettings as Record<string, unknown> | null;
    // An unsafe on-screen font is dropped, not a reason to refuse the project (like other font values).
    if (d && typeof d === "object" && !Array.isArray(d) && d.screenFont !== undefined && safeFontFamily(d.screenFont) === null)
      delete d.screenFont;
    if (
      !d || typeof d !== "object" || Array.isArray(d) ||
      (d.font !== undefined && (typeof d.font !== "string" || !d.font.trim())) ||
      (d.margins !== undefined && !isFourSides(d.margins)) ||
      (d.pageFooterText !== undefined && typeof d.pageFooterText !== "string") ||
      (d.pageNumberStyle !== undefined && !["n", "n-of-total"].includes(d.pageNumberStyle as string)) ||
      (d.frontMatterEnd !== undefined && typeof d.frontMatterEnd !== "string") ||
      (d.notes !== undefined && !["foot", "end"].includes(d.notes as string)) ||
      (d.noteNumbering !== undefined && !["continuous", "per-section"].includes(d.noteNumbering as string)) ||
      (d.toc !== undefined && typeof d.toc !== "boolean") ||
      (d.sectionHeadings !== undefined && typeof d.sectionHeadings !== "boolean") ||
      (d.hyphenate !== undefined && typeof d.hyphenate !== "boolean") ||
      (d.paragraphLook !== undefined && !["indent", "space"].includes(d.paragraphLook as string))
    )
      throw new Error("Invalid document settings.");
  }
  if (p.research) {
    const r = p.research;
    if (
      !Array.isArray(r.sources) ||
      !Array.isArray(r.notes) ||
      !Array.isArray(r.footnotes)
    )
      throw new Error("Invalid research data.");
    for (const source of r.sources)
      if (
        typeof source.id !== "string" ||
        typeof source.title !== "string" ||
        !Array.isArray(source.authors) ||
        !source.authors.every((a) => typeof a === "string") ||
        !sourceKinds.includes(source.kind)
      )
        throw new Error("Invalid research source.");
    if (
      r.sources.some(
        (source) =>
          (source.shortTitle !== undefined &&
            typeof source.shortTitle !== "string") ||
          (source.cslId !== undefined && typeof source.cslId !== "string") ||
          ["edition", "container", "institution", "event", "publishedDate", "manualFull", "manualShort", "manualBibliography",
            "articleNumber", "reportNumber", "genre", "medium", "duration", "archive", "archiveLocation", "eventPlace", "eventDate",
            "section", "status", "originalDate", "season", "episode"].some((key) => {
            const value = (source as unknown as Record<string, unknown>)[key];
            return value !== undefined && typeof value !== "string";
          }) ||
          ["unpublished", "changesOverTime", "notInZotero"].some((key) => {
            const value = (source as unknown as Record<string, unknown>)[key];
            return value !== undefined && typeof value !== "boolean";
          }) ||
          (source.periodicalKind !== undefined && !["newspaper", "magazine"].includes(source.periodicalKind as string)) ||
          (source.pdf !== undefined && !isSourcePdf(source.pdf)) ||
          (source.snapshot !== undefined && !isSourceSnapshot(source.snapshot)) ||
          (source.cslData !== undefined && (!source.cslData || typeof source.cslData !== "object" || Array.isArray(source.cslData))) ||
          (source.creators !== undefined && (!Array.isArray(source.creators) || source.creators.some((creator) =>
            !creator || typeof creator !== "object" || Array.isArray(creator) || typeof creator.role !== "string" ||
            [creator.given, creator.family, creator.literal, creator.suffix, creator.abbreviation].some((value) => value !== undefined && typeof value !== "string") ||
            (creator.organization !== undefined && typeof creator.organization !== "boolean")
          ))),
      )
    )
      throw new Error("Invalid research source.");
    if (
      r.pdfs !== undefined &&
      (!Array.isArray(r.pdfs) ||
        r.pdfs.some((pdf) => typeof pdf?.id !== "string" || !isSourcePdf(pdf)))
    )
      throw new Error("Invalid research PDF.");
    if (
      r.highlights !== undefined &&
      (!Array.isArray(r.highlights) ||
        r.highlights.some(
          (h) => !h || typeof h !== "object" || Array.isArray(h) || typeof h.id !== "string" || typeof h.assetId !== "string",
        ))
    )
      throw new Error("Invalid research highlights.");
    if (r.autoShortNotes !== undefined && typeof r.autoShortNotes !== "boolean")
      throw new Error("Invalid research data.");
    if (r.zoteroVersion !== undefined && (typeof r.zoteroVersion !== "number" || !Number.isFinite(r.zoteroVersion)))
      throw new Error("Invalid research data.");
    const policy = r.citationPolicy as { scope?: unknown; repeats?: unknown } | undefined;
    if (policy !== undefined && (!policy || typeof policy !== "object" || Array.isArray(policy) ||
      !["manuscript", "section"].includes(policy.scope as string) || !["short", "ibid"].includes(policy.repeats as string)))
      throw new Error("Invalid research data.");
    if (r.citationStyle !== undefined && !["chicago", "apa"].includes(r.citationStyle as string))
      throw new Error("Invalid research data.");
    for (const note of [...r.notes, ...r.footnotes])
      if (typeof note.id !== "string" || typeof note.text !== "string")
        throw new Error("Invalid research note.");
    if (r.footnotes.some((note) => note.form !== undefined && !["auto", "full", "short"].includes(note.form)))
      throw new Error("Invalid footnote form");
    if (r.footnotes.some((note) => note.narrative !== undefined && typeof note.narrative !== "boolean"))
      throw new Error("Invalid research note.");
    if (r.footnotes.some((note) => note.locatorLabel !== undefined && typeof note.locatorLabel !== "string"))
      throw new Error("Invalid research data.");
  }
  if (
    p.annotations &&
    (!Array.isArray(p.annotations) ||
      p.annotations.some(
        (a) =>
          typeof a.id !== "string" ||
          typeof a.entryId !== "string" ||
          typeof a.text !== "string" ||
          typeof a.quote !== "string" ||
          (a.anchor?.status === "attached" && !a.quote) ||
          (a.anchor !== undefined && !validCommentAnchor(a.anchor)),
      ))
  )
    throw new Error("Invalid annotations.");
  if (
    p.pageLayout &&
    (!["continuous", "pages"].includes(p.pageLayout.mode) ||
      !["letter", "a4", "legal", "a5", "b5", "executive"].includes(p.pageLayout.paper) ||
      !Number.isFinite(p.pageLayout.margin) ||
      !Number.isFinite(p.pageLayout.zoom) ||
      p.pageLayout.zoom < 25 ||
      p.pageLayout.zoom > 200 ||
      (p.pageLayout.topGap !== undefined &&
        (typeof p.pageLayout.topGap !== "number" ||
          !Number.isFinite(p.pageLayout.topGap) ||
          p.pageLayout.topGap < 0 ||
          p.pageLayout.topGap > MAX_PAGE_GAP)) ||
      (p.pageLayout.margins !== undefined && !isFourSides(p.pageLayout.margins)) ||
      (p.pageLayout.marginsLinked !== undefined && typeof p.pageLayout.marginsLinked !== "boolean") ||
      (p.pageLayout.lineLength !== undefined &&
        (typeof p.pageLayout.lineLength !== "number" || !Number.isFinite(p.pageLayout.lineLength) || p.pageLayout.lineLength <= 0)))
  )
    throw new Error("Invalid page settings.");
  if (p.groups !== undefined) {
    const seen = new Set<string>();
    if (
      !Array.isArray(p.groups) ||
      p.groups.some((g) => {
        const bad =
          !g || typeof g !== "object" || typeof g.id !== "string" || !g.id ||
          ["manuscript", "fragments", "research"].includes(g.id) || seen.has(g.id) ||
          typeof g.title !== "string" || !g.title.trim();
        if (!bad) {
          seen.add(g.id);
          // An unknown colour is dropped, never rejected: it is only a tint.
          if (g.colour !== undefined && !isSwatch(g.colour)) delete g.colour;
        }
        return bad;
      })
    )
      throw new Error("Invalid headers.");
  }
  if (
    p.groupTitles !== undefined &&
    (!p.groupTitles || typeof p.groupTitles !== "object" || Array.isArray(p.groupTitles) ||
      Object.entries(p.groupTitles).some(([key, title]) =>
        !["manuscript", "fragments", "research"].includes(key) || typeof title !== "string" || !title.trim()))
  )
    throw new Error("Invalid header names.");
  // An unknown key or colour is dropped, never rejected: it is only a tint.
  if (p.headerColours !== undefined) {
    const raw: unknown = p.headerColours;
    const kept: NonNullable<Project["headerColours"]> = {};
    if (raw && typeof raw === "object" && !Array.isArray(raw))
      for (const key of ["manuscript", "fragments", "research"] as const) {
        const colour = (raw as Record<string, unknown>)[key];
        if (isSwatch(colour)) kept[key] = colour;
      }
    if (Object.keys(kept).length) p.headerColours = kept;
    else delete p.headerColours;
  }
  const ids = new Set<string>();
  for (const e of p.entries) {
    if (
      !uuid.test(e.id) ||
      ids.has(e.id) ||
      !["section", "fragment"].includes(e.kind) ||
      typeof e.title !== "string" ||
      !e.title.trim() ||
      typeof e.text !== "string" ||
      typeof e.updatedAt !== "string" ||
      (e.group !== undefined && typeof e.group !== "string") ||
      (e.contentRevision !== undefined &&
        (!Number.isSafeInteger(e.contentRevision) || e.contentRevision < 0)) ||
      e.content?.type !== "doc" ||
      !Array.isArray(e.content.content)
    )
      throw new Error("Project contains an invalid entry.");
    // Refuse over-deep JSON before anything recurses into it, and drop hostile font values first.
    if (!jsonDepthOk(e.content)) throw new RangeError("Section content is nested too deeply to save.");
    sanitiseTextFormats(e.content);
    const doc = documentSchema.nodeFromJSON(e.content);
    doc.check();
    validateTableNesting(e.content);
    checkRustRules(doc);
    ids.add(e.id);
  }
  const sections = p.entries.filter((e) => e.kind === "section");
  if (
    new Set(p.order).size !== p.order.length ||
    p.order.length !== sections.length ||
    sections.some((e) => !p.order.includes(e.id))
  )
    throw new Error("Project section order is invalid.");
}

function isSourcePdf(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const pdf = value as Record<string, unknown>;
  return (
    typeof pdf.assetId === "string" &&
    /^[0-9a-f]{64}$/.test(pdf.assetId) &&
    typeof pdf.name === "string" &&
    Number.isSafeInteger(pdf.byteLength) &&
    (pdf.byteLength as number) > 0
  );
}

function isSourceSnapshot(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const snapshot = value as Record<string, unknown>;
  return (
    typeof snapshot.assetId === "string" &&
    /^[0-9a-f]{64}$/.test(snapshot.assetId) &&
    typeof snapshot.fetchedAt === "string" &&
    !Number.isNaN(Date.parse(snapshot.fetchedAt))
  );
}

function isFourSides(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const sides = value as Record<string, unknown>;
  return ["top", "right", "bottom", "left"].every(
    (side) => typeof sides[side] === "number" && Number.isFinite(sides[side]) && (sides[side] as number) >= 0,
  );
}

/**
 * store.rs refuses rich text deeper than 100 nodes, but serde_json stops first: it allows 127 nested JSON
 * levels, and the save payload wraps a section's content in 4 (the args object, the change, the entries array, the
 * entry), so content may be 123 levels deep, counted here with the doc object as level 1. A node costs two levels (the
 * node and its content list), so a bullet list nested 29 deep still saves and 30 does not. The count covers every array
 * and object, attrs and marks included, and stops at the cap, so it never recurses far.
 */
export const MAX_JSON_DEPTH = 123;
export function jsonDepthOk(value: unknown, depth = 1): boolean {
  if (!value || typeof value !== "object") return true;
  if (depth > MAX_JSON_DEPTH) return false;
  for (const child of Array.isArray(value) ? value : Object.values(value))
    if (!jsonDepthOk(child, depth + 1)) return false;
  return true;
}

/** Sets an unsafe fontFamily or fontSize on a textFormat mark to null, anywhere in the content. */
function sanitiseTextFormats(node: JSONContent): void {
  for (const mark of node.marks ?? [])
    if (mark?.type === "textFormat" && mark.attrs && typeof mark.attrs === "object") {
      const a = mark.attrs as Record<string, unknown>;
      if ("fontFamily" in a) a.fontFamily = safeFontFamily(a.fontFamily);
      if ("fontSize" in a) a.fontSize = safeFontSize(a.fontSize);
    }
  for (const child of node.content ?? []) sanitiseTextFormats(child);
}

/** The one refusal opening may repair (a table whose cells, spans or widths do not fit); message unchanged. */
export class TableShapeError extends RangeError {}

/** The Rust rules the editor schema does not state: table geometry (tableIsValid) and image text attributes. */
function checkRustRules(node: ReturnType<typeof documentSchema.nodeFromJSON>): void {
  node.descendants((n) => {
    if (n.type.name === "table") {
      if (!tableIsValid(n)) throw new TableShapeError("Table is not valid: spans, widths or rows are out of range.");
      return true;
    }
    if (n.type.name === "image")
      for (const key of ["alt", "title", "caption"])
        if (n.attrs[key] != null && typeof n.attrs[key] !== "string") throw new RangeError("Invalid image.");
    return true;
  });
}

// A cell's blockquote/list can contain a table even though direct table children
// are excluded by the schema. Check descendants to enforce unnested tables.
function validateTableNesting(node: JSONContent, insideTable = false): void {
  if (node.type === "table" && insideTable)
    throw new RangeError("Tables cannot be nested.");
  for (const child of node.content ?? [])
    validateTableNesting(child, insideTable || node.type === "table");
}

function validCommentAnchor(value: unknown): value is CommentAnchor {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const anchor = value as CommentAnchor;
  return anchor.version === 1 &&
    Number.isSafeInteger(anchor.from) && anchor.from >= 0 &&
    Number.isSafeInteger(anchor.to) && anchor.to >= anchor.from &&
    Number.isSafeInteger(anchor.entryRevision) && anchor.entryRevision >= 0 &&
    typeof anchor.prefix === "string" && typeof anchor.suffix === "string" &&
    ["attached", "detached", "ambiguous"].includes(anchor.status) &&
    (anchor.lost === undefined || (anchor.lost === true && anchor.status === "detached" && anchor.from === anchor.to)) &&
    (anchor.status !== "attached" || anchor.to > anchor.from);
}
