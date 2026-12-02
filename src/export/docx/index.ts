import {
  AlignmentType,
  Document,
  LevelFormat,
  Packer,
  PageBreak,
  Paragraph,
  SectionType,
  TableOfContents,
  TextRun,
} from "docx";
import type { AssetId, PendingAsset } from "../../assets/types";
import { documentBlocks, type ExportProject } from "../document";
import { defaultFontSource, type ExportFontSource } from "../fontSource";
import {
  endnoteProperties,
  endnotesFor,
  footnoteProperties,
  footnotesFor,
} from "./notes";
import { createEndnoteBlocks } from "../document/notes";
import { tocEntries } from "../document/toc";
import { createPageLabels, hyphenationOptions, sectionPage } from "./page";
import { createParagraph, embeddedFonts } from "./runs";
import { createBlockToDocx, tableWidth } from "./tables";
import { exportMargins } from "../../page/margins";
import { customTypeface } from "../../editor/documentFont";

export async function exportDocx(
  project: ExportProject,
  assets: Map<AssetId, PendingAsset> = new Map(),
  fontSource: ExportFontSource = defaultFontSource(),
): Promise<Blob> {
  const d = documentBlocks(project, assets),
    s = d.settings;
  const fonts = await embeddedFonts(d.blocks, d.notes, fontSource);
  // A chosen installed or added font is named here, not embedded; an unsafe name falls back to Times New Roman.
  const font =
    s.font === "mono"
      ? "Courier New"
      : s.font === "sans"
        ? "Arial"
        : (customTypeface(s.font) ?? "Times New Roman");
  const paragraph = createParagraph(s);
  const tableWidthTwips = tableWidth(project.pageLayout?.paper, exportMargins(s).left, exportMargins(s).right);
  const blockToDocx = createBlockToDocx(paragraph, tableWidthTwips);
  const { showLabel, numberAtTop, numberFooter, numberHeader } = createPageLabels(s);
  const endnoteTitles = Object.fromEntries(
    project.entries
      .filter((entry) => entry.kind === "section")
      .map((entry) => [entry.id, entry.title]),
  );
  // Endnotes that restart per section cannot be native in Word (the library numbers an endnote on its
  // first paragraph, which would be the section title): Word gets the PDF's form, plain superscript
  // markers and a Notes section at the end. Continuous endnotes stay native.
  const gathered = s.notes === "end" && s.noteNumbering === "per-section";
  const plain = <T,>(value: T): T => {
    if (Array.isArray(value)) return value.map(plain) as T;
    if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      const { endnote: _drop, ...rest } = value as Record<string, unknown>;
      return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, plain(v)])) as T;
    }
    return value;
  };
  const documentSections = (
    s.noteNumbering === "per-section" && d.sections?.length
      ? d.sections
      : [{ id: "", title: "", blocks: d.blocks }]
  ).map((section) => (gathered ? { ...section, blocks: plain(section.blocks) } : section));
  const gatheredNotes = gathered ? createEndnoteBlocks(d.notes, endnoteTitles, "per-section") : [];
  // Contents (setting off: nothing changes). A real Word table-of-contents field over Heading 1-2, written after the
  // title page (Chicago) or the title line; Word shows the cached headings now and the page numbers once fields update.
  const contents = s.toc
    ? [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Contents", bold: true })] }),
        new TableOfContents("Contents", {
          hyperlink: true,
          headingStyleRange: "1-2",
          cachedEntries: tocEntries([...d.blocks, ...gatheredNotes]).map(({ level, text }) => ({ title: text, level })),
        }),
        new Paragraph({ children: [new PageBreak()] }),
      ]
    : [];
  const bodyChildren = (blocks: typeof d.blocks, first: boolean) => {
    const children = blocks.map((block) => blockToDocx(block, false));
    if (!contents.length || !first) return children;
    const at =
      project.templateId === "chicago"
        ? blocks.findIndex((block) => block.kind === "pageBreak") + 1
        : project.title.trim() ? 1 : 0;
    return [...children.slice(0, at), ...contents, ...children.slice(at)];
  };
  const wordSections = documentSections.map((section, index) => {
    const last = index === documentSections.length - 1;
    return {
      properties: {
        ...(documentSections.length > 1 && index > 0
          ? { type: SectionType.CONTINUOUS }
          : {}),
        titlePage:
          index === 0 &&
          (project.templateId === "chicago" || !!s.pageFirstDifferent),
        // Page numbers start once, in the first Word section; the others carry on.
        page: index === 0 ? sectionPage(project, s) : (({ pageNumbers: _p, ...rest }) => rest)(sectionPage(project, s)),
        ...(s.notes === "end" && !gathered
          ? { endnoteProperties: endnoteProperties(s.noteNumbering ?? "continuous") }
          : footnoteProperties(s.noteNumbering ?? "continuous")
            ? { footnoteProperties: footnoteProperties(s.noteNumbering ?? "continuous") }
            : {}),
      },
      footers: showLabel && !numberAtTop ? { default: numberFooter } : undefined,
      headers: showLabel && numberAtTop ? { default: numberHeader } : undefined,
      children: [
        ...bodyChildren(section.blocks, index === 0),
        ...(last && gathered ? gatheredNotes.map((block) => blockToDocx(block, false)) : []),
        ...(last && d.bibliography.length
          ? [
              new Paragraph({
                text: "Bibliography",
                pageBreakBefore: true,
                alignment: AlignmentType.CENTER,
              }),
              ...d.bibliography.map((item) =>
                item.heading
                  ? new Paragraph({
                      children: [new TextRun({ text: item.text, bold: true })],
                      spacing: { before: 240, after: 120 },
                    })
                  : new Paragraph({
                      indent: { left: 720, hanging: 720 },
                      spacing: { line: 240, after: 240 },
                      children: item.parts.map(
                        (part) => new TextRun({ text: part.text, italics: part.italic }),
                      ),
                    }),
              ),
            ]
          : []),
        ...(last && s.notes === "end" && !gathered
          ? [
              new Paragraph({
                text: "Notes",
                pageBreakBefore: true,
                alignment: AlignmentType.CENTER,
              }),
            ]
          : []),
      ],
    };
  });
  const buildDoc = (docFonts: typeof fonts) => {
    return new Document({
    ...(docFonts.length ? { fonts: docFonts } : {}),
    ...hyphenationOptions(s),
    numbering: {
      config: [
        ...new Map(
          d.blocks.filter((b) => b.list).map((b) => [b.list!.id, b.list!]),
        ).values(),
      ].map((list) => ({
        reference: `personal-word-${list.kind}-${list.id}`,
        levels: Array.from({ length: 9 }, (_, level) => ({
          level,
          format:
            list.kind === "ordered" ? LevelFormat.DECIMAL : LevelFormat.BULLET,
          text:
            list.kind === "ordered"
              ? `%${level + 1}.`
              : ["•", "◦", "▪"][level % 3],
          alignment: AlignmentType.START,
          start:
            level === list.level && list.kind === "ordered" ? list.start : 1,
          style: {
            paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } },
          },
        })),
      })),
    },
    styles: {
      paragraphStyles: [1, 2, 3, 4, 5, 6].map((level) => ({
        id: `Heading${level}`,
        name: `Heading ${level}`,
        basedOn: "Normal",
        next: "Normal",
        quickFormat: true,
        run: { font, size: s.fontSize * 2, color: "000000", bold: true },
        paragraph: { spacing: { before: 240, after: 120 } },
      })),
      default: {
        document: {
          run: { font, size: s.fontSize * 2 },
          paragraph: {
            spacing: { line: Math.round(s.lineSpacing * 240), after: 0 },
          },
        },
      },
    },
    ...(s.notes === "end" && gathered
      ? {}
      : s.notes === "end"
      ? {
          endnotes: endnotesFor(
            d.notes,
            endnoteTitles,
            s.noteNumbering ?? "continuous",
          ),
        }
      : { footnotes: footnotesFor(d.notes) }),
    sections: wordSections,
    });
  };
  try {
    return await Packer.toBlob(buildDoc(fonts));
  } catch (error) {
    // One font the packer rejects must not fail the whole export: rebuild once
    // without fonts, so the file is exactly the no-font export as before.
    if (!fonts.length) throw error;
    return Packer.toBlob(buildDoc([]));
  }
}
