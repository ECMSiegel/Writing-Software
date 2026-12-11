// What a project's page layout does, read from its template. Exports and page labels ask this
// instead of comparing the template id with a name, so a new look (APA) is one more entry here.

export type LayoutTraits = {
  /** The first section is a title page: kept apart from the body. */
  titlePage: boolean;
  /** The title page carries no number and the next page is page 1. */
  titlePageUnnumbered: boolean;
  /** The bibliography list is shown even when the project has no sources. */
  listAlwaysShown: boolean;
  /** Heading look; absent means "plain". Set by the APA style. */
  headingLook?: "plain" | "apa";
  /** Block quote look; absent means "single". Set by the APA style. */
  blockQuote?: "single" | "body";
};

const CHICAGO: LayoutTraits = { titlePage: true, titlePageUnnumbered: true, listAlwaysShown: true };
const OTHER: LayoutTraits = { titlePage: false, titlePageUnnumbered: false, listAlwaysShown: false };
/** The APA student-paper template: a title page like Chicago's, but APA numbers it page 1. */
const APA_TEMPLATE: LayoutTraits = { ...CHICAGO, titlePageUnnumbered: false };

export function layoutTraits(templateId: string | undefined): LayoutTraits {
  return { ...(templateId === "chicago" ? CHICAGO : templateId === "apa" ? APA_TEMPLATE : OTHER) };
}

/**
 * The traits of a project's layout: the template's, with the APA look laid over them when the project's
 * citation style is APA. The style forces only the numbered title page, the always-shown References list,
 * the heading looks and the block-quote look; whether there is a title page at all stays the template's.
 * (The style is read here by its value, not through `citationStyleOf`, so this file imports nothing.)
 */
export function projectLayout(project: { templateId?: string; research?: { citationStyle?: string } }): LayoutTraits {
  const traits = layoutTraits(project.templateId);
  if (project.research?.citationStyle !== "apa") return traits;
  return { ...traits, titlePageUnnumbered: false, listAlwaysShown: true, headingLook: "apa", blockQuote: "body" };
}
