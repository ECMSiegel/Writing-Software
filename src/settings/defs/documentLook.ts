import { createElement } from "react";
import { Dropdown } from "../../components/Dropdown";
import { useDocumentFontOptions } from "../../fonts/registry";
import { exportKeywordOptions } from "../../editor/documentFont";
import type { Project } from "../../model";
import { defineSetting } from "../store";

// Two named looks of the same writing: "On screen" (the editor) and "Exported document" (Word and PDF).
// The stored `documentSettings.font` stays the EXPORT font, so every existing project exports as before.
// `documentSettings.screenFont` is new and optional: while it is absent the editor follows `font` as it always did.

// On screen, sans is the interface font; in an export the same keyword means Arial (Word) or Noto Sans (PDF).
const SCREEN_KEYWORDS = [
  { value: "sans", label: "Sans (the interface font)" },
  { value: "serif", label: "Serif (Times New Roman)" },
  { value: "mono", label: "Mono (Courier New)" },
];

/** A typeface list: the three keywords, then every added and installed family. A stored name that is not listed still shows. */
function TypefaceDropdown({ label, value, first, keywords, set }: { label: string; value: string; first: { value: string; label: string }[]; keywords: { value: string; label: string }[]; set: (v: string) => void }) {
  const families = useDocumentFontOptions().map((o) => ({ value: o.label, label: o.label }));
  const options = [...first, ...keywords, ...families];
  if (!options.some((o) => o.value === value)) options.push({ value, label: value });
  return createElement(Dropdown<string>, { label, value, options, onChange: set });
}

/** The face the editor shows now, whether it is stored or not. */
// Today the editor shows serif or mono when the stored font says so, and the interface font for anything else.
const editorFont = (p: Project) => {
  const { screenFont, font } = p.documentSettings ?? {};
  return screenFont ?? (font === "serif" || font === "mono" ? font : "sans");
};

export const screenTypeface = defineSetting<string>({
  id: "page.screenTypeface",
  help: "The typeface you see while writing; exports keep theirs. \"As before\" shows Times New Roman or Courier New if the Document typeface is one of them, else the interface font.",
  reach: "project",
  default: "today",
  parse: (raw) => (typeof raw === "string" && raw.trim() ? raw : undefined),
  label: "On-screen typeface",
  tab: "writing",
  group: "This document",
  subgroup: "Type",
  order: 5,
  keywords: ["font", "typeface", "editor", "on screen", "installed"],
  control: {
    kind: "custom",
    render: ({ value, set }) =>
      createElement(TypefaceDropdown, {
        label: "On-screen typeface",
        value: String(value),
        first: [{ value: "today", label: "As before" }],
        keywords: SCREEN_KEYWORDS,
        set: (v) => set(v),
      }),
  },
  project: {
    get: (project) => project.documentSettings?.screenFont ?? "today",
    set: (project, value) => {
      const { screenFont: _drop, ...rest } = project.documentSettings ?? {};
      return {
        ...project,
        documentSettings: value === "today" ? (rest as typeof project.documentSettings) : { ...rest, screenFont: value },
      };
    },
  },
});

export const exportTypeface = defineSetting<string>({
  id: "page.exportTypeface",
  help: "The typeface used in Word and PDF exports. Changing it does not change the typeface you see on screen.",
  reach: "project",
  default: "serif",
  parse: (raw) => (typeof raw === "string" && raw.trim() ? raw : undefined),
  label: "Document typeface",
  tab: "writing",
  group: "This document",
  subgroup: "Type",
  order: 6,
  keywords: ["font", "typeface", "word", "pdf", "export", "installed"],
  control: {
    kind: "custom",
    render: ({ value, set }) =>
      createElement(TypefaceDropdown, { label: "Document typeface", value: String(value), first: [], keywords: exportKeywordOptions, set: (v) => set(v) }),
  },
  project: {
    get: (project) => project.documentSettings?.font ?? "serif",
    // The editor must not move when the export font does: pin what it shows now before changing the export font.
    set: (project, value) => ({
      ...project,
      documentSettings: {
        ...project.documentSettings,
        screenFont: editorFont(project),
        font: value,
      } as typeof project.documentSettings,
    }),
  },
});

// Holds nothing: one button that makes the exported typeface the one shown on screen.
export const copyScreenTypeface = defineSetting<null>({
  id: "page.copyScreenTypeface",
  help: "Makes the exported typeface match the one you see on screen. Sans on screen is the interface font, but exports as Arial in Word and Noto Sans in PDF.",
  reach: "project",
  default: null,
  parse: () => undefined,
  label: "Typeface source",
  tab: "writing",
  group: "This document",
  subgroup: "Type",
  order: 7,
  keywords: ["copy", "typeface", "font", "same", "on screen", "export", "copy from on screen"],
  buttonsOnly: true,
  control: {
    kind: "custom",
    render: ({ set }) =>
      createElement("button", { type: "button", className: "settings-text-action", onClick: () => set(true) }, "Copy from on screen"),
  },
  project: {
    get: () => null,
    set: (project) => {
      const face = editorFont(project);
      return {
        ...project,
        documentSettings: { ...project.documentSettings, font: face, screenFont: face } as typeof project.documentSettings,
      };
    },
  },
});
