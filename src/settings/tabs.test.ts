import { describe, expect, it } from "vitest";
import { allSettings } from "./store";
import "./registry";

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
});
