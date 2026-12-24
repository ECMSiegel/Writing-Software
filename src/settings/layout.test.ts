import { describe, expect, it } from "vitest";
import { allSettings } from "./store";
import "./registry";
import { drawsRow } from "./SettingRow";
import { NOT_ROWS, TABS } from "./pageConfig";
import { GROUPS, byGroup, groupKey } from "./layout";

// W16: the order of the groups on each Settings tab, written down as it is today.
const drawn = () => allSettings().filter((def) => !NOT_ROWS.has(def.id) && drawsRow(def));

describe("Settings group order", () => {
  it("every drawn row's group is listed for its tab", () => {
    for (const def of drawn()) expect(GROUPS[def.tab], def.id).toContain(def.group);
  });

  it("the order is the one written down, and byGroup keeps it", () => {
    expect(GROUPS).toEqual({
      general: ["Launch", "My setup"],
      appearance: ["Theme", "Sidebar", "Dock", "Font and size", "Page and accent colours", "Caret and selection"],
      writing: ["Focus mode", "Toolbar and strip", "PDF", "Prose check", "Page", "Reading", "This document"],
      shortcuts: [],
      goals: [],
      storage: ["Recently deleted", "Backups"],
    });
    for (const { id } of TABS) {
      const names = byGroup(drawn().filter((def) => def.tab === id)).map(([name]) => name);
      expect(names, id).toEqual(GROUPS[id].filter((g) => names.includes(g)));
    }
  });

  it("a group is keyed by its tab and its name", () => {
    const def = drawn()[0];
    expect(groupKey(def)).toBe(`${def.tab}:${def.group}`);
  });
});
