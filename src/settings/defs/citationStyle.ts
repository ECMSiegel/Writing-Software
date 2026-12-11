import { emptyResearch } from "../../research/types";
import { citationStyleOf, type CitationStyleId } from "../../research/citationStyle";
import { defineSetting } from "../store";

// The one field this writes is `research.citationStyle`. Choosing Chicago removes the key, so Chicago -> APA -> Chicago
// gives back exactly the same project. The template, page settings, document and note records are never touched.
export const citationStyleSetting = defineSetting<CitationStyleId>({
  id: "research.citationStyle",
  reach: "project",
  default: "chicago",
  parse: (raw) => (raw === "chicago" || raw === "apa" ? raw : undefined),
  label: "Citation style",
  tab: "writing",
  group: "This document",
  subgroup: "Page numbers and notes",
  order: 35,
  keywords: ["APA", "Chicago", "references", "bibliography"],
  control: {
    kind: "choice",
    options: [
      { value: "chicago", label: "Chicago" },
      { value: "apa", label: "APA 7" },
    ],
  },
  project: {
    get: (project) => citationStyleOf(project.research),
    set: (project, value) => {
      if (value === "apa") return { ...project, research: { ...(project.research ?? emptyResearch()), citationStyle: "apa" } };
      if (!project.research || project.research.citationStyle === undefined) return project;
      const { citationStyle: _removed, ...research } = project.research;
      return { ...project, research };
    },
  },
});
