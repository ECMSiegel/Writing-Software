import type { DocumentSettings } from "../../research/types";
import { defineSetting } from "../store";

type NotePlacement = NonNullable<DocumentSettings["notes"]>;
type NoteNumbering = NonNullable<DocumentSettings["noteNumbering"]>;

export const notePlacement = defineSetting<NotePlacement>({
  id: "page.notes",
  reach: "project",
  default: "foot",
  parse: (raw) => raw === "foot" || raw === "end" ? raw : undefined,
  label: "Note placement",
  tab: "writing",
  group: "This document",
  subgroup: "Page numbers and notes",
  order: 40,
  keywords: ["footnotes", "endnotes", "export"],
  control: {
    kind: "choice",
    options: [
      { value: "foot", label: "Footnotes" },
      { value: "end", label: "Endnotes" },
    ],
  },
  project: {
    get: (project) => project.documentSettings?.notes ?? "foot",
    set: (project, value) => ({
      ...project,
      documentSettings: { ...project.documentSettings, notes: value },
    }),
  },
});

export const noteNumbering = defineSetting<NoteNumbering>({
  id: "page.noteNumbering",
  reach: "project",
  default: "continuous",
  parse: (raw) => raw === "continuous" || raw === "per-section" ? raw : undefined,
  label: "Note numbering",
  tab: "writing",
  group: "This document",
  subgroup: "Page numbers and notes",
  order: 50,
  keywords: ["restart", "section", "continuous"],
  control: {
    kind: "choice",
    options: [
      { value: "continuous", label: "Continuous" },
      { value: "per-section", label: "Restart each section" },
    ],
  },
  project: {
    get: (project) => project.documentSettings?.noteNumbering ?? "continuous",
    set: (project, value) => ({
      ...project,
      documentSettings: { ...project.documentSettings, noteNumbering: value },
    }),
  },
});
