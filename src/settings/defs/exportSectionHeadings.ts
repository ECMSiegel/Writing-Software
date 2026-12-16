import { defineSetting } from "../store";

// Whether exports include each section's title as a heading; absent means on.
export const exportSectionHeadings = defineSetting<boolean>({
  id: "export.sectionHeadings",
  reach: "project",
  default: true,
  parse: (raw) => (typeof raw === "boolean" ? raw : undefined),
  label: "Section headings",
  tab: "writing",
  group: "This document",
  subgroup: "Contents",
  order: 11,
  help: "Puts each section's title above its text in every export of this project. Turn it off when the paper should read as one continuous piece.",
  keywords: ["export", "section", "headings", "titles", "contents"],
  control: { kind: "toggle" },
  project: {
    get: (project) => project.documentSettings?.sectionHeadings ?? true,
    set: (project, value) => ({
      ...project,
      documentSettings: { ...project.documentSettings, sectionHeadings: value },
    }),
  },
});
