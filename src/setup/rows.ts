import type { JSONContent } from "@tiptap/core";
import { onScreenFace } from "../editor/documentFont";
import { defaultPageLayout, screenplayStyles, type PageLayout } from "../editor/formatting";
import { layoutTraits } from "../layoutTraits";
import type { Project } from "../model";
import { formatMargin, type MarginUnit } from "../page/margins";
import { editorSettings, type StoredDocumentSettings } from "../research/documentSettingsDefaults";
import type { DocumentSettings } from "../research/types";

// What the Document setup rows read and write. Every write lays the patch over what the project stored,
// never over the editor's fallbacks, so one row never changes how anything else looks or exports.

/** The project's page layout, or the writing page's default (WriterShell: continuous view) for a project that never stored one. */
export const layoutOf = (p: Project): PageLayout =>
  p.pageLayout ?? { ...defaultPageLayout, margin: editorSettings(p.documentSettings).marginInches * 96 };

export function withDocumentSettings(
  p: Project,
  patch: Partial<DocumentSettings>,
  remove: (keyof DocumentSettings)[] = [],
): Project {
  const documentSettings: StoredDocumentSettings = { ...p.documentSettings, ...patch };
  for (const key of remove) delete documentSettings[key];
  return { ...p, documentSettings };
}

export type ParagraphsMode = "indent" | "space" | "none";

export const paragraphsOf = (s?: StoredDocumentSettings): ParagraphsMode =>
  s?.paragraphLook ?? (s?.firstLineIndent ? "indent" : "none");

export function withParagraphs(p: Project, mode: ParagraphsMode): Project {
  return mode === "none"
    ? withDocumentSettings(p, { firstLineIndent: false }, ["paragraphLook"])
    : withDocumentSettings(p, { paragraphLook: mode, firstLineIndent: mode === "indent" });
}

const hasScreenplayStyle = (node: JSONContent): boolean =>
  screenplayStyles.some((style) => style === node.attrs?.paragraphStyle) || !!node.content?.some(hasScreenplayStyle);

/** Its template says so, or a paragraph carries one of the screenplay styles. */
const isScreenplay = (p: Project): boolean =>
  !!layoutTraits(p.templateId).screenplay || p.entries.some((entry) => hasScreenplayStyle(entry.content));

/**
 * Stores new faces in place of the old ones. The screenplay tools (the style list, Tab through the styles) are there when
 * `onScreenFace` is mono, so `screenFont` is written where the faces alone would break the rule: a screenplay that has
 * the tools keeps them whatever its typeface, and a project that is no screenplay never has them after a change.
 */
export function withFaces(p: Project, faces: Pick<StoredDocumentSettings, "font" | "screenFont">): Project {
  const next = withDocumentSettings(p, faces, "screenFont" in faces ? [] : ["screenFont"]);
  const mono = (project: Project) => onScreenFace(project.documentSettings) === "mono";
  const tools = isScreenplay(p) && (mono(p) || mono(next));
  return tools === mono(next) ? next : withDocumentSettings(next, { screenFont: tools ? "mono" : "serif" });
}

/** One typeface for screen and export. A blank value is refused: a project holding it would not open. */
export function withTypeface(p: Project, value: string): Project {
  return value.trim() ? withFaces(p, { font: value }) : p;
}

/** The stored margins in px, labelled in the paper's unit. */
export const marginPresets = (unit: MarginUnit): { value: string; label: string }[] =>
  [48, 72, 96, 120, 144, 168, 192].map((px) => ({ value: String(px), label: formatMargin(px, unit) }));

export function lineSpacingOptions(current: number): { value: string; label: string }[] {
  const options = [
    { value: "1", label: "Single" },
    { value: "1.15", label: "1.15" },
    { value: "1.5", label: "1.5" },
    { value: "2", label: "Double" },
  ];
  return options.some((o) => o.value === String(current))
    ? options
    : [...options, { value: String(current), label: String(current) }];
}
