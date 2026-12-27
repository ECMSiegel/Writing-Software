import { createElement } from "react";
import { ColourField } from "../../components/controls/ColourField";
import { HEX } from "../../looks/controls";
import { defineSetting, parseBool } from "../store";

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
