import { defineSetting, parseBool } from "../store";

export type FocusUnit = "paragraph" | "sentence";

// Focus mode options. The toolbar button only turns Focus mode on or off; everything else is here.
// Every default reproduces Focus mode as it was before these rows existed.
export const focusUnit = defineSetting<FocusUnit>({
  id: "focus.unit",
  reach: "app",
  default: "paragraph",
  parse: (raw) => (raw === "paragraph" || raw === "sentence" ? raw : undefined),
  label: "Keep bright",
  tab: "writing",
  group: "Focus mode",
  keywords: ["focus", "sentence", "paragraph", "dim", "unit"],
  control: { kind: "choice", options: [{ value: "paragraph", label: "Paragraph" }, { value: "sentence", label: "Sentence" }] },
});

export const focusDim = defineSetting<number>({
  id: "focus.dim",
  reach: "app",
  default: 0.35,
  // Opacity of everything outside the bright part, kept between 0.1 and 0.6.
  parse: (raw) => (typeof raw === "number" && Number.isFinite(raw) ? Math.min(0.6, Math.max(0.1, raw)) : undefined),
  label: "Dimmed text opacity",
  tab: "writing",
  group: "Focus mode",
  keywords: ["focus", "dim", "opacity", "strength"],
  control: { kind: "number", min: 0.1, max: 0.6, step: 0.05 },
});

export const focusHideToolbar = defineSetting<boolean>({
  id: "focus.hideToolbar",
  reach: "app",
  default: true,
  parse: parseBool,
  label: "Hide the toolbar",
  tab: "writing",
  group: "Focus mode",
  keywords: ["focus", "toolbar", "format bar", "hide"],
  control: { kind: "toggle" },
});

export const focusHideSidebar = defineSetting<boolean>({
  id: "focus.hideSidebar",
  reach: "app",
  default: false,
  parse: parseBool,
  label: "Hide the sidebar",
  tab: "writing",
  group: "Focus mode",
  keywords: ["focus", "sidebar", "hide"],
  control: { kind: "toggle" },
});

export const focusHideFooter = defineSetting<boolean>({
  id: "focus.hideFooter",
  reach: "app",
  default: false,
  parse: parseBool,
  label: "Hide the footer",
  tab: "writing",
  group: "Focus mode",
  keywords: ["focus", "footer", "word count", "hide"],
  control: { kind: "toggle" },
});
