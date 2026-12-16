import { defineSetting } from "../store";

// A contents list in Read, a contents page in the PDF and a table-of-contents field in the Word file. Off, both are as before.
export const tableOfContents = defineSetting<boolean>({
  id: "page.toc",
  help: "Adds a contents list of your sections to Read, and a contents page built from your top two heading levels to the PDF and the Word file.",
  reach: "project",
  default: false,
  parse: (raw) => (typeof raw === "boolean" ? raw : undefined),
  label: "Table of contents",
  tab: "writing",
  group: "This document",
  subgroup: "Contents",
  order: 10,
  keywords: ["contents", "headings", "read", "export", "toc"],
  control: { kind: "toggle" },
  project: {
    get: (project) => project.documentSettings?.toc ?? false,
    set: (project, value) => ({
      ...project,
      documentSettings: { ...project.documentSettings, toc: value },
    }),
  },
});
