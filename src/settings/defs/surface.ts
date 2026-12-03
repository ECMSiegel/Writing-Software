import { defaultPageLayout } from "../../editor/formatting";
import { defineSetting, parseBool } from "../store";

const HEX = /^#[0-9a-f]{6}$/i;
// "" means the colour the system or the editor already uses (today).
const colourParse = (raw: unknown) => (typeof raw === "string" && (raw === "" || HEX.test(raw)) ? raw : undefined);

export const caretColour = defineSetting<string>({
  id: "caret.colour",
  reach: "app",
  default: "",
  parse: colourParse,
  label: "Caret colour",
  tab: "writing",
  group: "Caret and selection",
  order: 10,
  keywords: ["caret", "cursor", "insertion point", "colour", "color"],
  control: { kind: "colour" },
});

export const caretBlink = defineSetting<boolean>({
  id: "caret.blink",
  reach: "app",
  default: true,
  parse: parseBool,
  label: "Blinking caret",
  tab: "writing",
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
  tab: "writing",
  group: "Caret and selection",
  order: 30,
  keywords: ["selection", "highlight", "colour", "color"],
  control: { kind: "colour" },
});

export const currentLineSetting = defineSetting<boolean>({
  id: "currentLine",
  reach: "app",
  default: false,
  parse: parseBool,
  label: "Tint the current line",
  tab: "writing",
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
  reach: "project",
  default: "today",
  parse: (raw) => (raw === "today" || (typeof raw === "string" && (LINE_CHOICES as readonly string[]).includes(raw)) ? (raw as LineChoice) : undefined),
  label: "Line length",
  tab: "page",
  group: "Continuous view",
  order: 10,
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
