import type { TabId } from "./store";
import { PALETTE_HELP } from "./GeneralSettings";

export const TABS: { id: TabId; label: string }[] = [
  { id: "general", label: "General" },
  { id: "appearance", label: "Appearance" },
  { id: "writing", label: "Writing" },
  { id: "shortcuts", label: "Shortcuts" },
  { id: "goals", label: "Goals" },
  { id: "storage", label: "Storage" },
];
/** Tabs whose own blocks need an open project: with no project (the Projects-page dialog) such a tab
 *  shows only if it has rows that reach every project. A new tab that is all project-only goes here. */
export const NEEDS_PROJECT = new Set<TabId>(["goals", "writing"]);
/** Declared in the list but not drawn as plain rows: they have their own block, or a decision still open with the owner.
 *  Focus mode and Prose check are toolbar states, like the rulers: showing them is the owner's call. */
export const NOT_ROWS = new Set([
  "general.interfaceFont",
  "page.ruler.top",
  "page.ruler.side",
  "page.splitRatio",
  "page.asideWidth",
  "writing.focusMode",
  "writing.proseCheck",
]);
/** What "Reset all settings" leaves alone, besides every project's own settings: saved things, not settings
 *  (custom looks), and the interface font, which goes back by its own step. Add an id here to keep a setting. */
export const RESET_ALL_KEEPS = new Set(["look.custom", "general.interfaceFont", "prose.ignore", "prose.projectIgnore", "newProject.defaults"]);
/** "Reset everything" keeps custom looks (saved things) and the ignored words and phrases (typed by the person). */
export const EVERYTHING_KEEPS = new Set(["look.custom", "prose.ignore"]);
/** Writing ends with this group; its rows sit under three small headings, in this order. */
export const THIS_DOCUMENT = "This document";
export const DOCUMENT_PARTS = ["Type", "Page numbers and notes", "Contents"];
/** Blocks that are not plain rows, so a search can still send a person to them. */
export const BLOCKS: { label: string; tab: TabId; reach: "app" | "project"; keywords: string[]; help?: string[]; needsProject?: true }[] = [
  { label: "Theme", reach: "app", tab: "appearance", keywords: ["appearance", "light", "dark", "system", "palette", "color", "colour"], help: [PALETTE_HELP] },
  { label: "Interface font", reach: "app", tab: "appearance", keywords: ["font", "typeface", "add font"] },
  { label: "Templates", reach: "app", tab: "writing", keywords: ["template", "new project"], needsProject: true },
  { label: "Bottom rows", reach: "project", tab: "appearance", keywords: ["read", "comments", "history", "hide"], needsProject: true },
  { label: "Keyboard shortcuts", reach: "app", tab: "shortcuts", keywords: ["keys", "chord", "keyboard"] },
  { label: "Goals", reach: "project", tab: "goals", keywords: ["word goal", "daily", "deadline"] },
  { label: "Storage location", reach: "app", tab: "storage", keywords: ["folder", "path", "where"] },
];
