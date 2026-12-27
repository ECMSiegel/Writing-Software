import type { Project } from "../../model";
import type { AssetId, PendingAsset } from "../../assets/types";
import { refuseLostMarks } from "../../derived/footnoteLocations";
import { printsTitleLine, projectLayout } from "../../layoutTraits";
import { headingStyleOf } from "../../page/headingLook";
import { paperPt } from "../../page/paper";
import type { BibliographyItem } from "../../research/bibliography";
import type { ApaFormatted } from "../../research/apa/types";
import { citationStyleOf, referenceItems } from "../../research/citationStyle";
import { resolveCitationContext } from "../../research/noteForms";
import {
  defaultDocumentSettings,
  emptyResearch,
  type DocumentSettings,
  type ResearchData,
} from "../../research/types";
import { createVisit } from "./blocks";
import { createImageBlock } from "./images";
import { createInline } from "./inline";
import { createFootnotes } from "./notes";
import { exportMargins } from "../../page/margins";
import { pageHeaderBand } from "../pageLabel";
import { blobBytes } from "../blobBytes";
export type ExportProject = Project & {
  research?: ResearchData;
  documentSettings?: Partial<DocumentSettings>;
  /** The APA citations, formatted just before an export (`withApaFormatting`); never saved. */
  apa?: ApaFormatted;
};
export type Inline = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  lineBreak?: boolean;
  /** Raised: a note number, or the writer's own mark. Like `subscript`, true or absent, never false. */
  superscript?: boolean;
  subscript?: boolean;
  footnote?: number;
  endnote?: number;
  link?: string;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  highlight?: string;
  /** An APA in-text citation (a run of one); a Chicago project has none. */
  apaCite?: true;
};
export type ListInfo = {
  kind: "bullet" | "ordered";
  level: number;
  number?: number;
  id: number;
  start: number;
  /** A later block of an item: it stands under the item's words and has no marker of its own. */
  continued?: true;
};
/** The bullet or number that opens a list item's first block; "" for any other block. */
export const marker = (b: Block) =>
  !b.list || b.list.continued ? "" : b.list.kind === "bullet" ? "• " : `${b.list.number ?? 1}. `;
export type ImageBlockData = {
  assetId: AssetId;
  bytes: Uint8Array;
  mime: "image/png" | "image/jpeg";
  /** Size in points, already fitted to the available width/height. */
  width: number;
  height: number;
  alt: string;
  /** Web or mail address the picture links to (http, https or mailto only); Word export only. */
  href?: string;
};
export type TableCellData = {
  header: boolean;
  blocks: Block[];
  colspan?: number;
  rowspan?: number;
};
export type TableBlockData = {
  columns: number;
  rows: TableCellData[][];
  colWidths?: number[];
};
export type Block = {
  runs: Inline[];
  /** Keep this block on the same page as the one after it (an image and its caption). */
  keepNext?: boolean;
  /** Present when kind is "image". */
  image?: ImageBlockData;
  /** Present when kind is "table". */
  table?: TableBlockData;
  kind: string;
  level?: number;
  /** Only on the project-name line: never in a contents list, never a Word heading style. */
  listed?: false;
  /** Only on a typed heading: its words for a contents list, read by the Contents page's own rule. The export's own headings have none. */
  words?: string;
  align?: string;
  style?: string;
  indentLeft?: number;
  indentRight?: number;
  firstLineIndent?: number;
  lineHeight?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  list?: ListInfo;
};
/** Every block, each one before the blocks in its cells. */
export const allBlocks = (blocks: Block[]): Block[] =>
  blocks.flatMap((b) => [b, ...(b.table?.rows.flatMap((row) => row.flatMap((cell) => allBlocks(cell.blocks))) ?? [])]);
/** The header words at the top of the page. `alone`: without the number, which is at the foot or off. */
export type HeaderBand = { text: string; alone: boolean; side: "left" | "center" | "right" };
/** The page's own rule (`pageHeaderBand`) for any page but a bare first one; `alone` is its `withNumber` turned round. */
export function headerBandOf(s: Pick<DocumentSettings, "pageNumbers" | "pageHeaderText" | "pageNumberPosition">): HeaderBand {
  const { text, side, withNumber } = pageHeaderBand(s, undefined, 1)!;
  return { text, alone: !withNumber, side };
}
export function documentBlocks(
  project: ExportProject,
  assets: Map<AssetId, PendingAsset> = new Map(),
) {
  const layout = projectLayout(project);
  const data = project.research ?? emptyResearch();
  if (citationStyleOf(data) === "apa" && !project.apa)
    throw new Error("APA citations were not formatted for this export. Try the export again.");
  refuseLostMarks(project);
  const context = resolveCitationContext({ ...project, research: data });
  const settings = { ...defaultDocumentSettings, ...project.documentSettings };
  const { notes, reference, startSection } = createFootnotes(
    data,
    context,
    { notes: settings.notes, noteNumbering: settings.noteNumbering },
    project.apa,
  );
  const inline = createInline(reference);
  const blocks: Block[] = [];
  const { width: paperWidth, height: paperHeight } = paperPt(
    project.pageLayout?.paper,
  );
  const margins = exportMargins(settings);
  const textWidth = paperWidth - (margins.left + margins.right) * 72,
    textHeight = paperHeight - (margins.top + margins.bottom) * 72;
  const imageBlock = createImageBlock(assets, textHeight, settings.fontSize, settings.lineSpacing);
  const visit = createVisit(blocks, textWidth, inline, imageBlock, settings.paragraphLook, settings.fontSize, layout.blockQuote, headingStyleOf(project.templateId, layout.headingLook));
  // The only name a file prints that the writer did not type on the page; section names never print.
  const titleLine = printsTitleLine(project);
  if (titleLine) blocks.push({ kind: "heading", level: 1, listed: false, runs: [{ text: project.title, bold: true }] });
  const sections: { blocks: Block[] }[] = [];
  let firstSection = true;
  for (const id of project.order) {
    const e = project.entries.find((e) => e.id === id && e.kind === "section");
    const start = firstSection ? 0 : blocks.length;
    if (e) {
      startSection(e.id);
      visit(e.content);
    }
    if (layout.titlePage && id === project.order[0])
      blocks.push({ kind: "pageBreak", runs: [] });
    if (e) {
      sections.push({ blocks: blocks.slice(start) });
      firstSection = false;
    }
  }
  return {
    blocks,
    /** `blocks[0]` is the project-name line. */
    titleLine,
    headerBand: headerBandOf(settings),
    ...(settings.noteNumbering === "per-section" ? { sections } : {}),
    notes,
    settings,
    bibliography: settings.bibliography
      ? referenceItems(project, settings, project.apa)
      : ([] as BibliographyItem[]),
  };
}
export const safeFilename = (title: string) =>
  title.replace(/[\\/:*?"<>|]/g, "_").trim() || "Document";

export async function saveExport(blob: Blob, name: string) {
  // Building a document alone should not initialise the storage layer.
  const { saveFile } = await import("../../native/saveFile");
  const result = await saveFile({
    name,
    type: blob.type,
    data: await blobBytes(blob),
    filters: [{
      name: name.endsWith(".pdf") ? "PDF" : name.endsWith(".md") ? "Markdown" : name.endsWith(".txt") ? "Plain text" : "Word document",
      extensions: [name.split(".").at(-1)!],
    }],
  });
  if (result.outcome === "failed") throw result.message;
  return result.outcome !== "cancelled";
}
