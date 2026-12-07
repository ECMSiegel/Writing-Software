import type { DocumentSettings } from "../../research/types";
import type { PageLayout } from "../../editor/formatting";
import { defineSetting } from "../store";

// Rulers: two raw "true"/"false" strings (not JSON). The side ruler's key is absent in storage
// written before it existed; null then means "follows the top ruler".
export const rulerTop = defineSetting<boolean>({
  id: "page.ruler.top",
  reach: "app",
  default: false,
  parse: (raw) => (typeof raw === "boolean" ? raw : undefined),
  label: "Top ruler",
  tab: "writing",
  group: "Rulers",
  keywords: ["ruler", "margin"],
  control: { kind: "toggle" },
  legacy: { key: "folio.workspace.ruler", read: (raw) => raw === "true", write: (v) => String(v) },
});
export const rulerSide = defineSetting<boolean | null>({
  id: "page.ruler.side",
  reach: "app",
  default: null,
  parse: (raw) => (typeof raw === "boolean" ? raw : undefined),
  label: "Side ruler",
  tab: "writing",
  group: "Rulers",
  keywords: ["ruler", "margin"],
  control: { kind: "toggle" },
  legacy: {
    key: "folio.workspace.side-ruler",
    read: (raw) => (raw === null ? null : raw === "true"),
    write: (v) => String(v),
  },
});

// Share of the width the left pane takes in split view; stored as plain text, kept between 0.25 and 0.75.
const clampRatio = (r: number) => Math.min(0.75, Math.max(0.25, r));
export const splitRatio = defineSetting<number>({
  id: "page.splitRatio",
  reach: "app",
  default: 0.5,
  parse: (raw) => (typeof raw === "number" && Number.isFinite(raw) ? clampRatio(raw) : undefined),
  label: "Split view ratio",
  tab: "writing",
  group: "Panes",
  control: { kind: "number", min: 0.25, max: 0.75, step: 0.01 },
  legacy: {
    key: "personal-word.splitRatio",
    read: (raw) => {
      const n = Number(raw ?? NaN);
      return Number.isFinite(n) ? clampRatio(n) : undefined;
    },
    write: (v) => String(clampRatio(v)),
  },
});

// Width in px of the research panel beside the page. The window clamps it (App.tsx clampAside).
export const asideWidth = defineSetting<number>({
  id: "page.asideWidth",
  reach: "app",
  default: 390,
  parse: (raw) => (typeof raw === "number" && raw ? raw : undefined),
  label: "Research panel width",
  tab: "writing",
  group: "Panes",
  control: { kind: "number", min: 260, max: 720, step: 1, unit: "px" },
  legacy: {
    key: "personal-word.asidePanelWidth",
    read: (raw) => {
      try {
        return Number(JSON.parse(raw ?? "null")) || undefined;
      } catch {
        return undefined;
      }
    },
    write: (v) => JSON.stringify(v),
  },
});

// Project settings: stored inside the project, changed through the app's own save path.
export const pageLayout = defineSetting<PageLayout | undefined>({
  id: "page.layout",
  reach: "project",
  default: undefined,
  parse: (raw) => (raw && typeof raw === "object" ? (raw as PageLayout) : undefined),
  label: "Page layout",
  tab: "writing",
  group: "Page",
  keywords: ["paper", "margin", "zoom", "pages", "continuous"],
  control: { kind: "custom", render: () => null },
  project: { get: (p) => p.pageLayout, set: (p, value) => ({ ...p, pageLayout: value }) },
});
export const documentSettings = defineSetting<Partial<DocumentSettings>>({
  id: "page.documentSettings",
  reach: "project",
  default: {},
  parse: (raw) => (raw && typeof raw === "object" ? (raw as Partial<DocumentSettings>) : undefined),
  label: "Document settings",
  tab: "writing",
  group: "Export",
  keywords: ["export", "font", "margin", "footnotes", "page numbers"],
  control: { kind: "custom", render: () => null },
  // Partial: read through editorSettings() / exportSettings(), never directly.
  project: { get: (p) => p.documentSettings, set: (p, value) => ({ ...p, documentSettings: value }) },
});
