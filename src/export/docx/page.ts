import { AlignmentType, Footer, Header, NumberFormat, PageNumber, PageReference, Paragraph, TabStopType, TextRun } from "docx";
import { projectLayout } from "../../layoutTraits";
import { paperPt } from "../../page/paper";
import { exportMargins } from "../../page/margins";
import type { ExportProject } from "../document";
import type { DocumentSettings } from "../../research/types";
import { pageLabelPosition, type PageNumbering } from "../pageLabel";

// Bookmark on the last paragraph: "page 3 of 12" asks Word for the page that bookmark is on, so Y is the last page's own number.
export const LAST_PAGE_BOOKMARK = "pw_last";

// Header or footer carrying the page number and optional header text, and the footer text.
export function createPageLabels(
  s: DocumentSettings,
  numbering: Pick<PageNumbering, "footerText" | "style"> & { totalPages?: boolean } = { footerText: "", style: "n" },
  textWidthTwips = 0,
) {
  const labelPosition = pageLabelPosition(s);
  const numberAtTop = labelPosition.startsWith("top");
  const numberAlignment = labelPosition.endsWith("left")
    ? AlignmentType.LEFT
    : labelPosition.endsWith("center")
      ? AlignmentType.CENTER
      : AlignmentType.RIGHT;
  const headerText = (s.pageHeaderText ?? "").trim();
  const footerText = numbering.footerText.trim();
  const showLabel = s.pageNumbers || !!headerText;
  const numberRuns = () =>
    !s.pageNumbers
      ? []
      : numbering.style === "n-of-total"
        ? [
            new TextRun({ text: "page " }),
            new TextRun({ children: [PageNumber.CURRENT] }),
            new TextRun({ text: " of " }),
            numbering.totalPages ? new TextRun({ children: [PageNumber.TOTAL_PAGES] }) : new PageReference(LAST_PAGE_BOOKMARK),
          ]
        : [new TextRun({ children: [PageNumber.CURRENT] })];
  const labelRuns = () => [
    ...(headerText ? [new TextRun({ text: s.pageNumbers ? headerText + " " : headerText })] : []),
    ...numberRuns(),
  ];
  const numberParagraph = () => new Paragraph({ alignment: numberAlignment, children: labelRuns() });
  // The footer text shares the line with a right-aligned number (a right tab stop), else it has a line of its own.
  const sameLine = footerText && showLabel && !numberAtTop && numberAlignment === AlignmentType.RIGHT && textWidthTwips > 0;
  const footerParagraphs = () => {
    const parts: Paragraph[] = [];
    if (footerText && sameLine)
      parts.push(
        new Paragraph({
          tabStops: [{ type: TabStopType.RIGHT, position: textWidthTwips }],
          children: [new TextRun({ text: footerText }), new TextRun({ children: ["\t"] }), ...labelRuns()],
        }),
      );
    else {
      if (footerText)
        parts.push(
          new Paragraph({
            alignment: showLabel && !numberAtTop && numberAlignment === AlignmentType.LEFT ? AlignmentType.RIGHT : AlignmentType.LEFT,
            children: [new TextRun({ text: footerText })],
          }),
        );
      if (showLabel && !numberAtTop) parts.push(numberParagraph());
    }
    return parts;
  };
  const footerParts = footerParagraphs();
  const footer = footerParts.length ? new Footer({ children: footerParts }) : undefined;
  const header = showLabel && numberAtTop ? new Header({ children: [numberParagraph()] }) : undefined;
  return { footer, header };
}

// Word's automatic hyphenation: added to the document only when the project turns it on.
export const hyphenationOptions = (s: { hyphenate?: boolean }) =>
  s.hyphenate ? { hyphenation: { autoHyphenation: true } } : {};

// Which part of the Word file a section is in when a front matter end is set: roman numerals, the section where
// the body starts (numbers restart at 1), and the rest of the body.
export type SectionRole = "front" | "body-start" | "body";

// Paper size, margins and numbering for the Word section.
export const sectionPage = (
  project: ExportProject,
  s: DocumentSettings,
  numbering: { first: boolean; role?: SectionRole } = { first: true },
) => {
  const margins = exportMargins(s);
  const { first, role } = numbering;
  // Chicago counts its title page as i when there is front matter, so roman numbering starts at 1 there.
  const pageNumbers =
    role === "front"
      ? { formatType: NumberFormat.LOWER_ROMAN, ...(first ? { start: 1 } : {}) }
      : role === "body-start"
        ? { start: 1, formatType: NumberFormat.DECIMAL }
        : role === "body"
          ? undefined
          : first
            ? { start: projectLayout(project).titlePageUnnumbered ? 0 : 1 }
            : undefined;
  return {
    ...(pageNumbers ? { pageNumbers } : {}),
    size: (({ width, height }) => ({ width: Math.round(width * 20), height: Math.round(height * 20) }))(paperPt(project.pageLayout?.paper)),
    margin: {
      top: margins.top * 1440,
      bottom: margins.bottom * 1440,
      left: margins.left * 1440,
      right: margins.right * 1440,
    },
  };
};
