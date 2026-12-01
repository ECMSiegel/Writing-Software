import {
  AlignmentType,
  Document,
  LevelFormat,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import type { AssetId, PendingAsset } from "../../assets/types";
import { documentBlocks, type ExportProject } from "../document";
import { defaultFontSource, type ExportFontSource } from "../fontSource";
import { footnotesFor } from "./notes";
import { createPageLabels, sectionPage } from "./page";
import { createParagraph, embeddedFonts } from "./runs";
import { createBlockToDocx, tableWidth } from "./tables";

export async function exportDocx(
  project: ExportProject,
  assets: Map<AssetId, PendingAsset> = new Map(),
  fontSource: ExportFontSource = defaultFontSource(),
): Promise<Blob> {
  const d = documentBlocks(project, assets),
    s = d.settings;
  const fonts = await embeddedFonts(d.blocks, d.notes, fontSource);
  const font =
    s.font === "mono"
      ? "Courier New"
      : s.font === "sans"
        ? "Arial"
        : "Times New Roman";
  const paragraph = createParagraph(s);
  const tableWidthTwips = tableWidth(project.pageLayout?.paper, s.marginInches);
  const blockToDocx = createBlockToDocx(paragraph, tableWidthTwips);
  const { showLabel, numberAtTop, numberFooter, numberHeader } = createPageLabels(s);
  const buildDoc = (docFonts: typeof fonts) => {
    return new Document({
    ...(docFonts.length ? { fonts: docFonts } : {}),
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
    footnotes: footnotesFor(d.notes),
    sections: [
      {
        properties: {
          titlePage: project.templateId === "chicago" || !!s.pageFirstDifferent,
          page: sectionPage(project, s),
        },
        footers: showLabel && !numberAtTop ? { default: numberFooter } : undefined,
        headers: showLabel && numberAtTop ? { default: numberHeader } : undefined,
        children: [
          ...d.blocks.map((b) => blockToDocx(b, false)),
          ...(d.bibliography.length
            ? [
                new Paragraph({
                  text: "Bibliography",
                  pageBreakBefore: true,
                  alignment: AlignmentType.CENTER,
                }),
                ...d.bibliography.map(
                  (b) =>
                    b.heading
                      ? new Paragraph({
                          children: [new TextRun({ text: b.text, bold: true })],
                          spacing: { before: 240, after: 120 },
                        })
                      : new Paragraph({
                          indent: { left: 720, hanging: 720 },
                          spacing: { line: 240, after: 240 },
                          children: b.parts.map(
                            (p) => new TextRun({ text: p.text, italics: p.italic }),
                          ),
                        }),
                ),
              ]
            : []),
        ],
      },
    ],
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
