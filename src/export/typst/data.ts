// Turns the shared export model (`documentBlocks`) into the plain JSON the Typst template reads (PLAN-TY D8).
// Layout rules the old exporter applies before layout (first-line indent, line spacing, list markers) are
// applied here, so the numbers in the data are final. Nothing here looks at the template name.
import type { AssetId, PendingAsset } from "../../assets/types";
import { projectLayout } from "../../layoutTraits";
import { citationStyleOf, listTitle } from "../../research/citationStyle";
import { exportMargins } from "../../page/margins";
import { paperPt } from "../../page/paper";
import { pageLabelPosition, pageNumberingOf } from "../pageLabel";
import { documentBlocks, type Block, type ExportProject, type Inline } from "../document";
import { createEndnoteBlocks } from "../document/notes";
import { placeSpans } from "../document/tables";
import { contentsEntries, tocEntries } from "../document/toc";
import { frontMatterBlockCount } from "../frontMatter";
import { noteParagraphs } from "../pdf/notes";
import type { FontPlan, TypstBlock, TypstCell, TypstData, TypstLang, TypstRun, TypstText } from "./types";

type Model = ReturnType<typeof documentBlocks>;
export type TypstDataOptions = { layoutId?: string; model?: Model };

const BODY_FAMILY: Record<string, string> = { serif: "Times New Roman", sans: "Arial", mono: "Courier New" };
const HEX = /^#[0-9a-fA-F]{6}$/;
const LINE_ENDS = /(\r\n|\r|\n|\t)/;

const SCRIPTS: [TypstLang, RegExp][] = [
  ["he", /\p{Script=Hebrew}/gu],
  ["ar", /\p{Script=Arabic}/gu],
  ["el", /\p{Script=Greek}/gu],
  ["ru", /\p{Script=Cyrillic}/gu],
];

/** The script with the most letters in the block's own text; a tie or no letters is English. */
export function langOf(text: string): TypstLang {
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  let best: TypstLang = "en";
  let bestCount = 0;
  let tie = false;
  for (const [lang, re] of SCRIPTS) {
    const n = (text.match(re) ?? []).length;
    if (n > bestCount) {
      best = lang;
      bestCount = n;
      tie = false;
    } else if (n > 0 && n === bestCount) tie = true;
  }
  // Letters of every other script (Latin and the rest) count as English.
  const others = letters - SCRIPTS.reduce((sum, [, re]) => sum + (text.match(re) ?? []).length, 0);
  if (tie || others >= bestCount) return "en";
  return best;
}

/** What one conversion carries along: the plan, the picture bytes met so far and which notes were already referenced. */
type Ctx = {
  s: Model["settings"];
  plan: FontPlan;
  images: Uint8Array[];
  /** The model's footnote reference id -> 1-based position in `notes` (empty in endnote mode). */
  noteIndex: Map<number, number>;
  seen: Set<number>;
};

function runsOf(inlines: Inline[], ctx: Ctx): TypstRun[] {
  const { plan } = ctx;
  const out: TypstRun[] = [];
  for (const r of inlines) {
    // The first reference to a footnote points at its entry; a repeat stays a plain superscript number.
    const noteAt = r.footnote === undefined ? undefined : ctx.noteIndex.get(r.footnote);
    if (noteAt !== undefined && !ctx.seen.has(noteAt)) {
      ctx.seen.add(noteAt);
      out.push({ note: noteAt });
      continue;
    }
    if (r.lineBreak) {
      out.push({ br: true });
      continue;
    }
    for (const piece of r.text.split(LINE_ENDS)) {
      if (piece === "") continue;
      if (piece === "\t") out.push({ tab: true });
      else if (/^(\r\n|\r|\n)$/.test(piece)) out.push({ br: true });
      else {
        const font = r.fontFamily ? plan.runFamily(r.fontFamily) : null;
        out.push({
          text: piece,
          ...(r.bold ? { bold: true } : {}),
          ...(r.italic ? { italic: true } : {}),
          ...(r.underline ? { underline: true } : {}),
          ...(r.strike ? { strike: true } : {}),
          ...(r.superscript ? { sup: true } : {}),
          ...(r.subscript ? { sub: true } : {}),
          ...(typeof r.fontSize === "number" && Number.isFinite(r.fontSize) && r.fontSize >= 1 ? { size: r.fontSize } : {}),
          ...(r.color && HEX.test(r.color) ? { color: r.color } : {}),
          ...(r.highlight && HEX.test(r.highlight) ? { highlight: r.highlight } : {}),
          ...(font ? { font } : {}),
        });
      }
    }
  }
  return out;
}

const plainText = (inlines: Inline[]) => inlines.map((r) => (r.lineBreak ? "\n" : r.text)).join("");
const marker = (b: Block) =>
  b.list?.kind === "bullet" ? "• " : b.list?.kind === "ordered" ? `${b.list.number ?? 1}. ` : "";
const ALIGNS = ["left", "center", "right", "justify"];

function textBlock(b: Block, ctx: Ctx, inCell: boolean): TypstText {
  const { s } = ctx;
  const kind = b.kind === "heading" ? "heading" : b.kind === "codeBlock" ? "code" : "paragraph";
  const text = plainText(b.runs);
  const lang = kind === "code" ? "en" : langOf(text);
  const m = marker(b);
  // What the contents lists for this heading, by the rule every file shares.
  const listed = inCell ? undefined : tocEntries([b])[0];
  return {
    kind,
    ...(kind === "heading" ? { level: b.level ?? 1, outlined: !!listed, ...(listed ? { plain: listed.text } : {}) } : {}),
    runs: kind === "code" ? [] : runsOf(b.runs, ctx),
    ...(kind === "code" ? { text } : {}),
    ...(b.align && ALIGNS.includes(b.align) ? { align: b.align as TypstText["align"] } : {}),
    lang,
    dir: lang === "he" || lang === "ar" ? "rtl" : "ltr",
    indentLeft: (b.indentLeft ?? 0) + (b.list ? 18 + 18 * b.list.level : 0),
    indentRight: b.indentRight ?? 0,
    firstLine: b.firstLineIndent ?? (s.firstLineIndent && !inCell && kind === "paragraph" && !b.list ? 36 : 0),
    spaceBefore: b.spaceBefore ?? 0,
    spaceAfter: b.spaceAfter ?? 0,
    lineSpacing: b.lineHeight ?? s.lineSpacing,
    ...(m ? { marker: m } : {}),
    ...(b.keepNext ? { keepNext: true } : {}),
  };
}

/** Rows joined by a merged cell down form one group (as in the old exporter); the leading all-header groups repeat. */
function headerRowCount(rows: { header: boolean }[][], placed: { rowspan: number }[][]): number {
  const groups: [number, number][] = [];
  for (let start = 0, end = 1; start < rows.length; start = end, end = start + 1) {
    for (let r = start; r < end; r++)
      rows[r].forEach((_, c) => {
        end = Math.max(end, Math.min(rows.length, r + placed[r][c].rowspan));
      });
    groups.push([start, end]);
  }
  const isHeader = (g: [number, number]) => rows.slice(g[0], g[1]).every((row) => row.length > 0 && row.every((c) => c.header));
  const leading = groups.findIndex((g) => !isHeader(g));
  const headerGroups = leading < 0 ? 1 : leading;
  return groups.slice(0, headerGroups).reduce((n, g) => n + (g[1] - g[0]), 0);
}

function convert(b: Block, ctx: Ctx, inCell = false): TypstBlock | null {
  if (b.kind === "pageBreak") return inCell ? null : { kind: "pageBreak" };
  if (b.image) {
    ctx.images.push(b.image.bytes);
    return {
      kind: "image",
      index: ctx.images.length - 1,
      format: b.image.mime === "image/png" ? "png" : "jpg",
      width: b.image.width,
      height: b.image.height,
      keepNext: !!b.keepNext,
    };
  }
  if (b.table) {
    const { placed } = placeSpans(b.table.rows);
    const rows: TypstCell[][] = b.table.rows.map((row, r) =>
      row.map((cell, c) => ({
        header: cell.header,
        colspan: placed[r][c].colspan,
        rowspan: placed[r][c].rowspan,
        blocks: cell.blocks.flatMap((cb) => convert(cb, ctx, true) ?? []),
      })),
    );
    return {
      kind: "table",
      columns: b.table.columns,
      ...(b.table.colWidths ? { colWidths: [...b.table.colWidths] } : {}),
      headerRows: headerRowCount(b.table.rows, placed),
      rows,
    };
  }
  if (b.kind === "paragraph" || b.kind === "heading" || b.kind === "codeBlock") return textBlock(b, ctx, inCell);
  throw new Error(`typst data: unknown block kind "${b.kind}"`);
}

export function typstData(
  project: ExportProject,
  assets: Map<AssetId, PendingAsset>,
  plan: FontPlan,
  options: TypstDataOptions = {},
): { data: TypstData; images: Uint8Array[] } {
  const model = options.model ?? documentBlocks(project, assets);
  const s = model.settings;
  const numbering = pageNumberingOf(project);
  const margins = exportMargins(s);
  const paper = paperPt(project.pageLayout?.paper);
  // The plan's body family always wins; an empty one falls back to the family the setting names.
  const body = plan.body || BODY_FAMILY[s.font] || BODY_FAMILY.serif;
  const footnotes = s.notes !== "end";
  const ctx: Ctx = {
    s,
    plan,
    images: [],
    noteIndex: new Map(footnotes ? model.notes.map((n, i) => [n.referenceId ?? n.number, i + 1] as const) : []),
    seen: new Set(),
  };
  // Endnotes follow the body under a Notes heading, as the old exporter draws them.
  const all: Block[] = footnotes ? model.blocks : [...model.blocks, ...createEndnoteBlocks(model.notes)];
  const layout = projectLayout(project);
  // Where the contents go: after the title page, or after the title line, or first (as the old exporter does).
  const firstBreak = all.findIndex((b) => b.kind === "pageBreak");
  const contentsAt = !s.toc || !contentsEntries(all).length ? -1 : layout.titlePage ? (firstBreak >= 0 ? firstBreak + 1 : 0) : model.titleLine ? 1 : 0;
  const bodyAt = frontMatterBlockCount(project, assets) || -1;
  const blocks: TypstBlock[] = [];
  all.forEach((b, i) => {
    if (i === contentsAt) blocks.push({ kind: "contents" });
    if (i === bodyAt) blocks.push({ kind: "bodyStart" });
    // The page is already new after the title page and at the body's start: a section that opens with its own break leaves no empty one.
    if (b.kind === "pageBreak" && (i === bodyAt || (layout.titlePage && i === firstBreak + 1))) return;
    blocks.push(convert(b, ctx)!);
  });
  if (contentsAt === all.length) blocks.push({ kind: "contents" });
  const notes = footnotes
    ? model.notes.map((n) => ({
        number: n.number,
        paragraphs: noteParagraphs(n.parts).map((para) => runsOf(para, ctx)),
      }))
    : [];
  const bibliographyTitle = listTitle(project.research);
  const bibliography = model.bibliography.length
    ? {
        title: bibliographyTitle,
        entries: model.bibliography.map((item) => ({
          heading: !!item.heading,
          runs: item.heading ? [{ text: item.text }] : runsOf(item.parts.map((p) => ({ text: p.text, italic: p.italic })), ctx),
        })),
      }
    : null;
  const data: TypstData = {
    version: 1,
    meta: { title: project.title },
    settings: {
      paper: { width: paper.width, height: paper.height },
      margins: { top: margins.top * 72, right: margins.right * 72, bottom: margins.bottom * 72, left: margins.left * 72 },
      fontSize: s.fontSize,
      lineSpacing: s.lineSpacing,
      hyphenate: !!s.hyphenate,
      font: { body, mono: plan.mono || BODY_FAMILY.mono },
      numbers: {
        show: !!s.pageNumbers,
        position: pageLabelPosition(s),
        headerText: (s.pageHeaderText ?? "").trim(),
        footerText: numbering.footerText,
        style: numbering.style,
        firstDifferent: !!s.pageFirstDifferent,
        band: { alone: model.headerBand.alone, side: model.headerBand.side },
      },
      endnotes: s.notes === "end",
    },
    layout: {
      id: options.layoutId ?? (citationStyleOf(project.research) === "apa" ? "apa" : "default"),
      titlePageFirst: layout.titlePageUnnumbered,
      bibliographyTitle,
    },
    blocks,
    notes,
    bibliography,
  };
  return { data, images: ctx.images };
}
