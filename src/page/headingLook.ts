// The typography of a sheet (G5): the document's face, size, spacing and indent, and how its headings look.
// Every sheet takes them from here, so headings look the same wherever a sheet is drawn. The heading numbers
// are typed here and nowhere else; CSS reads them as variables (editor/page-text.css).
import type { Editor } from "@tiptap/core";
import { documentFontStack } from "../editor/documentFont";
import { layoutTraits, projectLayout } from "../layoutTraits";
import { editorSettings, type StoredDocumentSettings } from "../research/documentSettingsDefaults";
import { paragraphsOf } from "../setup/rows";

export type HeadingStyle = "plain" | "chicago" | "apa";
export type HeadingLook = { sizePt: number; spaceBeforePt: number; bold: boolean };

export const HEADING_SIZES_PT: Readonly<Record<number, number>> = { 1: 20, 2: 16, 3: 14 };
export const HEADING_SPACE_BEFORE_PT = 9;

/** Plain headings are sized and regular. Chicago and APA stay at the text's size and bold; APA adds no space. */
export function headingLook(level: number, style: HeadingStyle, bodyPt: number): HeadingLook {
  return {
    sizePt: (style === "plain" && HEADING_SIZES_PT[level]) || bodyPt,
    spaceBeforePt: style === "apa" ? 0 : HEADING_SPACE_BEFORE_PT,
    bold: style !== "plain",
  };
}

export function headingStyleOf(templateId: string | undefined, look?: "plain" | "apa"): HeadingStyle {
  return look === "apa" ? "apa" : layoutTraits(templateId).titlePageUnnumbered ? "chicago" : "plain";
}

/** Levels 4 to 6 take the body size, which is the CSS's `inherit`: they need no variable. */
export function headingVars(style: HeadingStyle, bodyPt: number): Record<string, string> {
  const size = (level: number) => `${headingLook(level, style, bodyPt).sizePt}pt`;
  const { bold, spaceBeforePt } = headingLook(1, style, bodyPt);
  return {
    "--heading-1-size": size(1),
    "--heading-2-size": size(2),
    "--heading-3-size": size(3),
    "--heading-weight": bold ? "700" : "400",
    "--heading-space-before": `${spaceBeforePt}pt`,
  };
}

/** The one typography helper: what a sheet sets for its document settings and its heading style. */
export function documentType(settings: StoredDocumentSettings | undefined, headings: HeadingStyle): Record<string, string> {
  const look = editorSettings(settings);
  const paragraphs = paragraphsOf(look);
  return {
    "--document-font": documentFontStack(look.font),
    "--document-size": `${look.fontSize}pt`,
    "--document-line": String(look.lineSpacing),
    "--document-indent": paragraphs === "indent" ? "0.5in" : "0",
    ...(paragraphs === "space" ? { "--paragraph-margin": "0 0 1em" } : {}),
    ...headingVars(headings, look.fontSize),
  };
}

/** A project's own look, for a sheet that is not the writing page (History, Contents, Bibliography). */
export function projectType(project: {
  templateId?: string;
  research?: { citationStyle?: string };
  documentSettings?: StoredDocumentSettings;
}): Record<string, string> {
  return documentType(project.documentSettings, headingStyleOf(project.templateId, projectLayout(project).headingLook));
}

/** The plain look on the root, for a sheet that sets no project variables (Read and the scroll trial). */
export function installHeadingVars(
  root: { style: { setProperty(name: string, value: string): void } } = document.documentElement,
): void {
  for (const [name, value] of Object.entries(headingVars("plain", 12))) root.style.setProperty(name, value);
}

/** The size the Font size box shows: the selection's own, else a heading's drawn size, else the body's. */
export function shownSize(editor: Editor, headings: HeadingStyle, bodyPt: number): number {
  return (
    parseFloat(editor.getAttributes("textFormat").fontSize ?? "") ||
    (editor.isActive("heading") ? headingLook(editor.getAttributes("heading").level, headings, bodyPt).sizePt : bodyPt)
  );
}
