import { AlignmentType, BuilderElement, Footer, Header, NextAttributeComponent, NumberFormat, PageNumber, PageReference, Paragraph, TabStopType, TextRun, XmlComponent } from "docx";
import { projectLayout } from "../../layoutTraits";
import { paperPt } from "../../page/paper";
import { exportMargins } from "../../page/margins";
import { headerBandOf, type ExportProject } from "../document";
import type { DocumentSettings } from "../../research/types";
import { pageLabelPosition, type PageNumbering } from "../pageLabel";

// Bookmark on the last paragraph: "page 3 of 12" asks Word for the page that bookmark is on, so Y is the last page's own number.
export const LAST_PAGE_BOOKMARK = "pw_last";

// FX-9: how "of Y" is counted when no bookmark place works (native endnotes end the document). "section-pages": the
// body section's own pages (after roman front pages). "pages-minus-one": the document's pages less the unnumbered title page.
export type OfTotal = "section-pages" | "pages-minus-one";

const fieldChar = (type: "begin" | "separate" | "end", dirty = false) =>
  new BuilderElement<{ type: string; dirty?: boolean }>({
    name: "w:fldChar",
    attributes: { type: { key: "w:fldCharType", value: type }, ...(dirty ? { dirty: { key: "w:dirty", value: true } } : {}) },
  });

class Instruction extends XmlComponent {
  constructor(text: string) {
    super("w:instrText");
    this.root.push(new NextAttributeComponent({ space: { key: "xml:space", value: "preserve" } }));
    this.root.push(text);
  }
}

// { = { NUMPAGES } - 1 }: a formula field holding a NUMPAGES field, dirty (as the contents field is) so Word works it out
// when it opens the file.
const pagesLessOne = () =>
  new TextRun({
    children: [
      fieldChar("begin", true), new Instruction("= "),
      fieldChar("begin"), new Instruction("NUMPAGES"), fieldChar("separate"), fieldChar("end"),
      new Instruction(" - 1"), fieldChar("separate"), fieldChar("end"),
    ],
  });

const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT };

// Header or footer carrying the page number, the header text (always at the top) and the footer text.
export function createPageLabels(
  s: DocumentSettings,
  numbering: Pick<PageNumbering, "footerText" | "style"> & { totalPages?: boolean; ofTotal?: OfTotal } = { footerText: "", style: "n" },
  textWidthTwips = 0,
) {
  const labelPosition = pageLabelPosition(s);
  const numberAtTop = labelPosition.startsWith("top");
  const numberAlignment = labelPosition.endsWith("left")
    ? AlignmentType.LEFT
    : labelPosition.endsWith("center")
      ? AlignmentType.CENTER
      : AlignmentType.RIGHT;
  // Header words: at the top, on one line with the number only when the number is up there too.
  const band = headerBandOf(s);
  const footerText = numbering.footerText.trim();
  const showLabel = !!s.pageNumbers;
  const numberRuns = () =>
    !s.pageNumbers
      ? []
      : numbering.style === "n-of-total"
        ? [
            new TextRun({ text: "page " }),
            new TextRun({ children: [PageNumber.CURRENT] }),
            new TextRun({ text: " of " }),
            numbering.ofTotal === "section-pages"
              ? new TextRun({ children: [PageNumber.TOTAL_PAGES_IN_SECTION] })
              : numbering.ofTotal === "pages-minus-one"
                ? pagesLessOne()
                : numbering.totalPages ? new TextRun({ children: [PageNumber.TOTAL_PAGES] }) : new PageReference(LAST_PAGE_BOOKMARK),
          ]
        : [new TextRun({ children: [PageNumber.CURRENT] })];
  const labelRuns = () => [
    ...(!band.alone && band.text ? [new TextRun({ text: band.text + " " })] : []),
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
  const words = () => new Paragraph({ alignment: ALIGN[band.side], children: [new TextRun({ text: band.text })] });
  const top = !band.alone ? numberParagraph() : band.text ? words() : undefined;
  const header = top ? new Header({ children: [top] }) : undefined;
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
