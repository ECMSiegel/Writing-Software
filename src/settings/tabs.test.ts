import { describe, expect, it } from "vitest";
import { allSettings } from "./store";
import "./registry";
import { drawsRow } from "./SettingRow";
import { NOT_ROWS } from "./pageConfig";
import { MOVED_OUT } from "./layout";

// FP31: the Page and Sidebar tabs are gone. Every setting that existed before keeps its id and reach.
const BEFORE: [string, string][] = [
  ["accent", "app"],
  ["appIcon", "app"],
  ["appearance.density", "app"],
  ["appearance.main", "app"],
  ["backup.folder", "app"],
  ["backup.keep", "app"],
  ["caret.blink", "app"],
  ["caret.colour", "app"],
  ["currentLine", "app"],
  ["desk.colour", "app"],
  ["focus.dim", "app"],
  ["focus.hideFooter", "app"],
  ["focus.hideSidebar", "app"],
  ["focus.hideToolbar", "app"],
  ["focus.unit", "app"],
  ["footer.items", "app"],
  ["general.interfaceFont", "app"],
  ["general.launch", "app"],
  ["goals.main", "project"],
  ["look.id", "app"],
  ["newProject.defaults", "app"],
  ["page.asideWidth", "app"],
  ["page.colour", "app"],
  ["page.documentSettings", "project"],
  ["page.layout", "project"],
  ["page.noteNumbering", "project"],
  ["page.notes", "project"],
  ["page.ruler.side", "app"],
  ["page.ruler.top", "app"],
  ["page.splitRatio", "app"],
  ["page.whiteInDark", "app"],
  ["prose.ignore", "app"],
  ["prose.longSentence", "app"],
  ["prose.projectIgnore", "project"],
  ["prose.rules", "app"],
  ["selection.colour", "app"],
  ["sidebar.floating", "app"],
  ["sidebar.hidden", "project"],
  ["sidebar.hover", "app"],
  ["text.scale", "app"],
  ["toolbar.hidden", "app"],
  ["toolbar.order", "app"],
  ["trash.days", "app"],
  ["writing.focusMode", "app"],
  ["writing.proseCheck", "app"],
];

describe("settings tabs (FP31)", () => {
  const all = allSettings();
  it("every setting id that existed before still exists with the same reach", () => {
    const now = new Map(all.map((d) => [d.id, d.reach]));
    expect(BEFORE.filter(([id, reach]) => now.get(id) !== reach)).toEqual([]);
  });
  // The goals and the sidebar's rows are blocks of their own, not setting rows.
  it("no row of one project is left in Settings but the ignored words", () => {
    const own = all.filter((d) => d.reach === "project" && !NOT_ROWS.has(d.id) && !MOVED_OUT.has(d.id) && drawsRow(d));
    expect(own.map((d) => d.id).sort()).toEqual(["prose.projectIgnore"]);
  });
});
