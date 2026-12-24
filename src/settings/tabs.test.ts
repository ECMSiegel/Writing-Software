import { describe, expect, it } from "vitest";
import { allSettings } from "./store";
import "./registry";
import { drawsRow } from "./SettingRow";
import { NOT_ROWS } from "./pageConfig";
import { GROUPS } from "./layout";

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
  ["page.copyScreenTypeface", "project"],
  ["page.documentSettings", "project"],
  ["page.exportTypeface", "project"],
  ["page.footerText", "project"],
  ["page.frontMatterEnd", "project"],
  ["page.hyphenate", "project"],
  ["page.layout", "project"],
  ["page.noteNumbering", "project"],
  ["page.notes", "project"],
  ["page.numberStyle", "project"],
  ["page.paragraphLook", "project"],
  ["page.ruler.side", "app"],
  ["page.ruler.top", "app"],
  ["page.screenTypeface", "project"],
  ["page.splitRatio", "app"],
  ["page.toc", "project"],
  ["page.whiteInDark", "app"],
  ["pageLayout.lineLength", "project"],
  ["prose.ignore", "app"],
  ["prose.longSentence", "app"],
  ["prose.projectIgnore", "project"],
  ["prose.rules", "app"],
  ["reader.main", "app"],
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
  it("no setting is on a Page or Sidebar tab", () => {
    expect(all.filter((d) => (d.tab as string) === "page" || (d.tab as string) === "sidebar").map((d) => d.id)).toEqual([]);
  });
  it("every setting id that existed before still exists with the same reach", () => {
    const now = new Map(all.map((d) => [d.id, d.reach]));
    expect(BEFORE.filter(([id, reach]) => now.get(id) !== reach)).toEqual([]);
  });
  it("the Page rows are under Writing > This document, in three parts", () => {
    const parts = (id: string) => all.find((d) => d.id === id)?.subgroup;
    const mine = all.filter((d) => d.tab === "writing" && d.group === "This document");
    expect(mine.length).toBeGreaterThanOrEqual(12);
    expect(parts("page.screenTypeface")).toBe("Type");
    expect(parts("page.hyphenate")).toBe("Type");
    expect(parts("pageLayout.lineLength")).toBe("Type");
    expect(parts("page.footerText")).toBe("Page numbers and notes");
    expect(parts("page.notes")).toBe("Page numbers and notes");
    expect(parts("page.toc")).toBe("Contents");
  });
  it("the sidebar toggles are on Appearance, in a Sidebar group", () => {
    for (const id of ["sidebar.hover", "sidebar.floating"]) {
      const def = all.find((d) => d.id === id)!;
      expect([def.tab, def.group]).toEqual(["appearance", "Sidebar"]);
    }
  });
  // J5: each group of the two tabs, by the ids of its drawn rows. Sorted: the order inside a group is checked on the
  // built page (a unit test loads the settings in another order than the app).
  const drawn = (tab: string, group: string) =>
    all.filter((d) => d.tab === tab && d.group === group && !NOT_ROWS.has(d.id) && drawsRow(d)).map((d) => d.id).sort();
  it("Writing has twelve rows in four groups, then what is held over", () => {
    expect(GROUPS.writing).toEqual(["Focus mode", "Toolbar and strip", "PDF", "Prose check", "Page", "Reading", "This document"]);
    expect(Object.fromEntries(GROUPS.writing.slice(0, 4).map((g) => [g, drawn("writing", g)]))).toEqual({
      "Focus mode": ["focus.dim", "focus.hideFooter", "focus.hideSidebar", "focus.hideToolbar", "focus.unit"],
      "Toolbar and strip": ["footer.items", "toolbar.order"],
      PDF: ["export.pdfEngine"],
      "Prose check": ["prose.ignore", "prose.longSentence", "prose.projectIgnore", "prose.rules"],
    });
    expect(all.find((d) => d.id === "toolbar.hidden")?.tab).toBe("writing");
  });
  it("Appearance has its groups in order, and the template file is in General", () => {
    expect(GROUPS.appearance).toEqual(["Theme", "Sidebar", "Dock", "Font and size", "Page and accent colours", "Caret and selection"]);
    expect(Object.fromEntries(GROUPS.appearance.map((g) => [g, drawn("appearance", g)]))).toEqual({
      Theme: ["look.file", "look.id"],
      Sidebar: ["sidebar.floating", "sidebar.hover"],
      Dock: ["appIcon"],
      "Font and size": ["appearance.density", "text.scale"],
      "Page and accent colours": ["accent", "desk.colour", "page.colour", "page.whiteInDark"],
      "Caret and selection": ["caret.blink", "caret.colour", "currentLine", "selection.colour"],
    });
    expect(drawn("general", "My setup")).toContain("template.file");
  });
});
