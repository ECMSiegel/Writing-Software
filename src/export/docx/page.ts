import { AlignmentType, Footer, Header, PageNumber, Paragraph, TextRun } from "docx";
import { paperPt } from "../../page/paper";
import type { ExportProject } from "../document";
import type { DocumentSettings } from "../../research/types";
import { pageLabelPosition } from "../pageLabel";

// Header or footer carrying the page number and optional header text.
export function createPageLabels(s: DocumentSettings) {
  const labelPosition = pageLabelPosition(s);
  const numberAtTop = labelPosition.startsWith("top");
  const numberAlignment = labelPosition.endsWith("left")
    ? AlignmentType.LEFT
    : labelPosition.endsWith("center")
      ? AlignmentType.CENTER
      : AlignmentType.RIGHT;
  const headerText = (s.pageHeaderText ?? "").trim();
  const showLabel = s.pageNumbers || !!headerText;
  const numberParagraph = () =>
    new Paragraph({
      alignment: numberAlignment,
      children: [
        ...(headerText
          ? [new TextRun({ text: s.pageNumbers ? headerText + " " : headerText })]
          : []),
        ...(s.pageNumbers ? [new TextRun({ children: [PageNumber.CURRENT] })] : []),
      ],
    });
  const numberFooter = new Footer({ children: [numberParagraph()] });
  const numberHeader = new Header({ children: [numberParagraph()] });
  return { showLabel, numberAtTop, numberFooter, numberHeader };
}

// Paper size, margins and numbering start for the Word section.
export const sectionPage = (
  project: ExportProject,
  s: DocumentSettings,
) => ({
  pageNumbers: { start: project.templateId === "chicago" ? 0 : 1 },
  size: (({ width, height }) => ({
    width: Math.round(width * 20),
    height: Math.round(height * 20),
  }))(paperPt(project.pageLayout?.paper)),
  margin: {
    top: s.marginInches * 1440,
    bottom: s.marginInches * 1440,
    left: s.marginInches * 1440,
    right: s.marginInches * 1440,
  },
});
