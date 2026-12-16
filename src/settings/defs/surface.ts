import { createElement } from "react";
import { ColourField } from "../../components/controls/ColourField";
import { defaultPageLayout } from "../../editor/formatting";
import { defineSetting, parseBool } from "../store";

const HEX = /^#[0-9a-f]{6}$/i;
// "" means the colour the system or the editor already uses (today).
const colourParse = (raw: unknown) => (typeof raw === "string" && (raw === "" || HEX.test(raw)) ? raw : undefined);

/** A colour row: Default or a custom colour with its small swatch. Stored as "" for the colour already in use. */
const colourControl = (label: string, token: string, value: unknown, set: (v: unknown) => void) =>
  createElement(ColourField, { value: value ? String(value) : "default", set: (v) => set(v === "default" ? "" : v), label, token });

export const caretColour = defineSetting<string>({
  id: "caret.colour",
  reach: "app",
  default: "",
  parse: colourParse,
  label: "Caret colour",
  tab: "appearance",
  group: "Caret and selection",
  order: 10,
  keywords: ["caret", "cursor", "insertion point", "colour", "color"],
  control: { kind: "custom", render: ({ value, set }) => colourControl("Caret colour", "--text", value, set) },
});

export const caretBlink = defineSetting<boolean>({
  id: "caret.blink",
  reach: "app",
  default: true,
  parse: parseBool,
  label: "Blinking caret",
  tab: "appearance",
  group: "Caret and selection",
  order: 20,
  keywords: ["caret", "cursor", "blink", "flash"],
  control: { kind: "toggle" },
});

export const selectionColour = defineSetting<string>({
  id: "selection.colour",
  reach: "app",
  default: "",
  parse: colourParse,
  label: "Selection colour",
  tab: "appearance",
  group: "Caret and selection",
  order: 30,
  keywords: ["selection", "highlight", "colour", "color"],
  control: { kind: "custom", render: ({ value, set }) => colourControl("Selection colour", "--selection", value, set) },
});

export const currentLineSetting = defineSetting<boolean>({
  id: "currentLine",
  help: "Shades the whole paragraph or heading the cursor is in.",
  reach: "app",
  default: false,
  parse: parseBool,
  label: "Tint the current paragraph",
  tab: "appearance",
  group: "Caret and selection",
  order: 40,
  keywords: ["current line", "paragraph", "highlight", "caret"],
  control: { kind: "toggle" },
});

// Continuous view only: the text column is this many characters wide (the page's own margins still apply).
// "today" leaves the column at the page width, as before.
const LINE_CHOICES = ["50", "60", "70", "80", "90", "100", "110"] as const;
type LineChoice = "today" | (typeof LINE_CHOICES)[number];

export const lineLength = defineSetting<LineChoice>({
  id: "pageLayout.lineLength",
  help: "How many characters wide the text column is in continuous view. It has no effect in Page view. \"As today\" fills the page width.",
  reach: "project",
  default: "today",
  parse: (raw) => (raw === "today" || (typeof raw === "string" && (LINE_CHOICES as readonly string[]).includes(raw)) ? (raw as LineChoice) : undefined),
  label: "Line length",
  tab: "writing",
  group: "This document",
  subgroup: "Type",
  order: 30,
  keywords: ["line length", "column", "width", "characters", "measure", "continuous"],
  control: {
    kind: "choice",
    options: [{ value: "today", label: "As today" }, ...LINE_CHOICES.map((v) => ({ value: v, label: `${v} characters` }))],
  },
  project: {
    get: (project) => {
      const n = project.pageLayout?.lineLength;
      return n !== undefined && n >= 50 && n <= 110 ? (String(Math.round(n)) as LineChoice) : "today";
    },
    // A project with no pageLayout is shown with the default page (App.tsx), so the pick starts from that.
    set: (project, value) => {
      const layout = project.pageLayout ?? { ...defaultPageLayout, mode: "pages" as const };
      return { ...project, pageLayout: { ...layout, lineLength: value === "today" ? undefined : Number(value) } };
    },
  },
});
