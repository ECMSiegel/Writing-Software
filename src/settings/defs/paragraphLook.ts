import type { DocumentSettings } from "../../research/types";
import { defineSetting } from "../store";

type ParagraphLook = NonNullable<DocumentSettings["paragraphLook"]>;
// "today" is the choice that leaves the project without a look (the export's own first-line indent setting applies).
type LookChoice = ParagraphLook | "today";

// Export and the editor: body paragraphs (not list items or table cells). Paragraphs keep their own spacing and indent when they have it.
export const paragraphLook = defineSetting<LookChoice>({
  id: "page.paragraphLook",
  help: "Sets body paragraphs apart by a half-inch first-line indent or by a gap after each, on screen and in exports. \"As today\" keeps the project's own indent setting.",
  reach: "project",
  default: "today",
  parse: (raw) => (raw === "indent" || raw === "space" || raw === "today" ? raw : undefined),
  label: "Paragraph look",
  tab: "writing",
  group: "This document",
  subgroup: "Type",
  order: 10,
  keywords: ["indent", "space", "block", "export", "paragraph"],
  control: {
    kind: "choice",
    options: [
      { value: "today", label: "As today" },
      { value: "indent", label: "First-line indent" },
      { value: "space", label: "Space between paragraphs" },
    ],
  },
  project: {
    get: (project) => project.documentSettings?.paragraphLook ?? "today",
    set: (project, value) => ({
      ...project,
      documentSettings: {
        ...project.documentSettings,
        paragraphLook: value === "today" ? undefined : value,
      },
    }),
  },
});

export const hyphenate = defineSetting<boolean>({
  id: "page.hyphenate",
  help: "Lets long words break at line ends with a hyphen, on screen, in Word and in Typst PDFs. Classic PDFs are never hyphenated.",
  reach: "project",
  default: false,
  parse: (raw) => (typeof raw === "boolean" ? raw : undefined),
  label: "Hyphenate words",
  tab: "writing",
  group: "This document",
  subgroup: "Type",
  order: 20,
  keywords: ["hyphenation", "hyphens", "word", "export", "line breaks"],
  control: { kind: "toggle" },
  project: {
    get: (project) => project.documentSettings?.hyphenate ?? false,
    set: (project, value) => ({
      ...project,
      documentSettings: { ...project.documentSettings, hyphenate: value },
    }),
  },
});
