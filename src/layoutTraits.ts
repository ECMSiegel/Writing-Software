// What a project's page layout does, read from its template. Exports and page labels ask this
// instead of comparing the template id with a name, so a new look (APA) is one more entry here.

export type LayoutTraits = {
  /** The first section is a title page: kept apart from the body. */
  titlePage: boolean;
  /** The title page carries no number and the next page is page 1. */
  titlePageUnnumbered: boolean;
  /** The bibliography list is shown even when the project has no sources. */
  listAlwaysShown: boolean;
  /** Heading look (arrives with AP-8); absent means "plain". */
  headingLook?: "plain" | "apa";
  /** Block quote look (arrives with AP-8); absent means "single". */
  blockQuote?: "single" | "body";
};

const CHICAGO: LayoutTraits = { titlePage: true, titlePageUnnumbered: true, listAlwaysShown: true };
const OTHER: LayoutTraits = { titlePage: false, titlePageUnnumbered: false, listAlwaysShown: false };

export function layoutTraits(templateId: string | undefined): LayoutTraits {
  return { ...(templateId === "chicago" ? CHICAGO : OTHER) };
}

/**
 * The traits of a project's layout (the APA look is laid over this by card AP-8).
 * `research` is typed loosely on purpose: `ResearchData` has no `citationStyle` until card AP-1, and TypeScript refuses a type with no field in common.
 */
export function projectLayout(project: { templateId?: string; research?: object }): LayoutTraits {
  return layoutTraits(project.templateId);
}
