import { isTauri } from "@tauri-apps/api/core";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import type { Project } from "../../model";
import type { AssetId, PendingAsset } from "../../assets/types";
import { projectLayout } from "../../layoutTraits";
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
import { sectionHeadingsOn } from "../../research/documentSettingsDefaults";
import { createVisit } from "./blocks";
import { createImageBlock } from "./images";
import { createInline } from "./inline";
import { createFootnotes } from "./notes";
import { exportMargins } from "../../page/margins";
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
  superscript?: boolean;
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
};
export type ImageBlockData = {
  assetId: AssetId;
  bytes: Uint8Array;
  mime: "image/png" | "image/jpeg";
  /** Size in points, already fitted to the available width/height. */
  width: number;
  height: number;
  alt: string;
  caption?: Inline[];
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
export function documentBlocks(
  project: ExportProject,
  assets: Map<AssetId, PendingAsset> = new Map(),
) {
  const layout = projectLayout(project);
  const data = project.research ?? emptyResearch();
  if (citationStyleOf(data) === "apa" && !project.apa)
    throw new Error("APA citations were not formatted for this export. Try the export again.");
  const context = resolveCitationContext({ ...project, research: data });
  const settings = { ...defaultDocumentSettings, ...project.documentSettings };
  const { notes, reference } = createFootnotes(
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
  const visit = createVisit(blocks, textWidth, inline, imageBlock, settings.paragraphLook, settings.fontSize, layout.blockQuote);
  // Same title set as the Markdown export. The Chicago template leaves the
  // project title to the writer's own first page; empty titles add nothing.
  const titleBlock = (title: string, level: number, align?: string): Block[] =>
    title.trim() ? [{ kind: "heading", level, ...(align ? { align } : {}), runs: [{ text: title }] }] : [];
  // APA centres each section title like a level 1 heading; it stays level 2 in the contents and Word's styles.
  const sectionAlign = layout.headingLook === "apa" ? "center" : undefined;
  if (!layout.titlePage)
    blocks.push(...titleBlock(project.title, 1));
  const sections: { id: string; title: string; blocks: Block[] }[] = [];
  let firstSection = true;
  for (const id of project.order) {
    const e = project.entries.find((e) => e.id === id && e.kind === "section");
    const start = firstSection ? 0 : blocks.length;
    if (e) {
      // On Chicago the first section is the title page, so it carries no heading.
      if (!(layout.titlePage && id === project.order[0]) && sectionHeadingsOn(project.documentSettings))
        blocks.push(...titleBlock(e.title, 2, sectionAlign));
      visit(e.content);
      sections.push({ id: e.id, title: e.title, blocks: [] });
    }
    if (layout.titlePage && id === project.order[0])
      blocks.push({ kind: "pageBreak", runs: [] });
    if (e) {
      sections[sections.length - 1].blocks = blocks.slice(start);
      firstSection = false;
    }
  }
  return {
    blocks,
    ...(settings.noteNumbering === "per-section" ? { sections } : {}),
    notes,
    settings,
    bibliography: settings.bibliography
      ? referenceItems(project, settings, project.apa)
      : ([] as BibliographyItem[]),
  };
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const safeFilename = (title: string) =>
  title.replace(/[\\/:*?"<>|]/g, "_").trim() || "Document";

export async function saveExport(blob: Blob, name: string) {
  if (isTauri()) {
    const path = await save({
      defaultPath: name,
      filters: [
        {
          name: name.endsWith(".pdf") ? "PDF" : name.endsWith(".md") ? "Markdown" : name.endsWith(".txt") ? "Plain text" : "Word document",
          extensions: [name.split(".").at(-1)!],
        },
      ],
    });
    if (!path) return false;
    await invoke("export_bytes", {
      path,
      data: Array.from(new Uint8Array(await blob.arrayBuffer())),
    });
    return true;
  }
  downloadBlob(blob, name);
  return true;
}

