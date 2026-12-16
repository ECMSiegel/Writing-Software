import { readSidebarPreferences, writeSidebarPreferences, SIDEBAR_KEY } from "../../sidebarPreferences";
import { defineSetting, parseBool, type SettingDef } from "../store";

// Both live in the one sidebar object next to width and pinned, which ProjectSidebar writes.
// The writes go through the same helper as before, so the stored text is the same.
function through(raw: string | null, patch: Parameters<typeof writeSidebarPreferences>[1]): string {
  let out = raw ?? "";
  writeSidebarPreferences({ getItem: () => raw, setItem: (_k: string, v: string) => { out = v; } }, patch);
  return out;
}
const fake = (raw: string | null) => ({ getItem: () => raw });
const legacy = (field: "hover" | "floating"): NonNullable<SettingDef<boolean>["legacy"]> => ({
  key: SIDEBAR_KEY,
  read: (raw) => readSidebarPreferences(fake(raw))[field],
  write: (value, raw) =>
    field === "hover"
      ? through(raw, { ...readSidebarPreferences(fake(raw)), hover: value })
      : through(raw, { floating: value }),
});

export const sidebarHover = defineSetting<boolean>({
  id: "sidebar.hover",
  help: "When the sidebar is not pinned, moving the pointer onto the window's left edge opens it. Off, it opens only from that edge strip or the sidebar button.",
  reach: "app",
  default: true,
  parse: parseBool,
  label: "Reveal sidebar on hover",
  tab: "appearance",
  group: "Sidebar",
  keywords: ["hover", "reveal", "edge"],
  control: { kind: "toggle" },
  legacy: legacy("hover"),
});

export const sidebarFloating = defineSetting<boolean>({
  id: "sidebar.floating",
  help: "Puts the sidebar in the left margin with no panel behind it, and shows the citation card in place of the research panel, when the margins are wide enough.",
  reach: "app",
  default: false,
  parse: parseBool,
  label: "Floating sidebar and research",
  tab: "appearance",
  group: "Sidebar",
  keywords: ["floating", "margin"],
  control: { kind: "toggle" },
  legacy: legacy("floating"),
});

const ROWS = ["read", "comments", "history"];
// Which of the bottom rows this project hides.
export const sidebarHidden = defineSetting<string[]>({
  id: "sidebar.hidden",
  reach: "project",
  default: [],
  parse: (raw) => (Array.isArray(raw) && raw.every((x) => typeof x === "string") ? (raw as string[]) : undefined),
  label: "Bottom rows hidden",
  tab: "appearance",
  group: "Rows",
  keywords: ["read", "comments", "history", "hide"],
  control: { kind: "custom", render: () => null },
  project: {
    get: (p) => p.sidebarHidden,
    set: (p, value) => ({ ...p, sidebarHidden: ROWS.filter((r) => value.includes(r)) }),
  },
});
