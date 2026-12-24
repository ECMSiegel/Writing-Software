import { afterEach, describe, expect, it } from "vitest";
import "../settings/registry";
import { allSettings, bindProject, writeSetting, type SettingDef } from "../settings/store";
import { drawsRow } from "../settings/SettingRow";
import { scrollThroughSections } from "../settings/defs/scrollThroughSections";
import { SCROLL_SETTING_ID, scrollSections, scrollState, scrollWanted, type ScrollState } from "./sectionScroll";
import type { Entry, Project } from "../model";

// SC-4: the one setting of "Scroll through sections" and its one reader. Only a stored `true` turns it on.
// The definition itself, so these cases read the same in an ordinary build and in one built with VITE_SC_DISABLED=1.
const DEFS = [scrollThroughSections as SettingDef<unknown>];
const project = (settings?: Record<string, unknown>): Project =>
  ({ id: "P", title: "P", entries: [], order: [], ...(settings ? { settings } : {}) }) as unknown as Project;

describe("scrollWanted (SC-4)", () => {
  afterEach(() => bindProject(null, null));

  it("is true only for a stored true", () => {
    expect(SCROLL_SETTING_ID).toBe("writing.scrollThroughSections");
    expect(scrollWanted(project({ [SCROLL_SETTING_ID]: true }), DEFS)).toBe(true);
  });
  it("is false for absent, false, \"true\", 1 and null", () => {
    expect(scrollWanted(project({}), DEFS)).toBe(false);
    for (const stored of [false, "true", 1, null]) {
      expect(scrollWanted(project({ [SCROLL_SETTING_ID]: stored }), DEFS)).toBe(false);
    }
  });
  it("is false for a project with no settings, and for no project", () => {
    expect(scrollWanted(project(), DEFS)).toBe(false);
    expect(scrollWanted(null, DEFS)).toBe(false);
  });
  it("reads the registry: a stored true counts in an ordinary build and never in a withdrawn one (SC-18, SD15)", () => {
    expect(scrollWanted(project({ [SCROLL_SETTING_ID]: true }))).toBe(import.meta.env.VITE_SC_DISABLED !== "1");
  });
  it("is false when the definition is withdrawn (no def given), even with a stored true", () => {
    expect(scrollWanted(project({ [SCROLL_SETTING_ID]: true }), [])).toBe(false);
  });
  it("writing it keeps every other key of project.settings", () => {
    let current = project({ "prose.projectIgnore": ["Ada"], other: { deep: 1 } });
    bindProject(current, (change) => { current = change(current); return null; });
    writeSetting(scrollThroughSections, true);
    expect(current.settings).toEqual({ "prose.projectIgnore": ["Ada"], other: { deep: 1 }, [SCROLL_SETTING_ID]: true });
    expect(scrollWanted(current, DEFS)).toBe(true);
    writeSetting(scrollThroughSections, false);
    expect(current.settings).toEqual({ "prose.projectIgnore": ["Ada"], other: { deep: 1 }, [SCROLL_SETTING_ID]: false });
    expect(scrollWanted(current, DEFS)).toBe(false);
  });
  it("draws a toggle row in Writing > Page, and a withdrawn build keeps no definition (SC-18)", () => {
    expect(drawsRow(scrollThroughSections)).toBe(true);
    expect(scrollThroughSections.control).toEqual({ kind: "toggle" });
    expect([scrollThroughSections.tab, scrollThroughSections.group]).toEqual(["writing", "Page"]);
    expect(allSettings().some((d) => d.id === SCROLL_SETTING_ID)).toBe(import.meta.env.VITE_SC_DISABLED !== "1");
    expect(scrollThroughSections.id).toBe(SCROLL_SETTING_ID);
    expect([scrollThroughSections.reach, scrollThroughSections.default]).toEqual(["project", false]);
  });
});

// SC-5: which sections scroll (owner decision D), and when the mode is on, paused or inactive (decision E).
const ent = (id: string, kind: Entry["kind"] = "section", group?: string): Entry =>
  ({ id, kind, title: id, text: "", content: { type: "doc", content: [] }, updatedAt: "", origin: null, ...(group ? { group } : {}) }) as unknown as Entry;
function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as object)) deepFreeze(v);
  }
  return value;
}
const ids = (p: Project) => {
  const json = JSON.stringify(p);
  const out = scrollSections(deepFreeze(p)).map((e) => e.id);
  expect(JSON.stringify(p)).toBe(json); // nothing changed in place
  return out;
};

describe("scrollSections (SC-5)", () => {
  it("lists manuscript sections in order, with no fragments, each once", () => {
    const p = { id: "P", entries: [ent("a"), ent("f1", "fragment"), ent("b"), ent("c")], order: ["a", "f1", "b", "c"],
      settings: { [SCROLL_SETTING_ID]: true } } as unknown as Project;
    expect(ids(p)).toEqual(["a", "b", "c"]);
  });
  it("drops order ids with no entry, and an id listed twice shows once", () => {
    const p = { id: "P", entries: [ent("a"), ent("b")], order: ["a", "ghost", "b", "a"] } as unknown as Project;
    expect(ids(p)).toEqual(["a", "b"]);
  });
  it("includes empty sections", () => {
    const empty = { ...ent("e"), text: "", content: { type: "doc", content: [{ type: "paragraph" }] } } as Entry;
    const p = { id: "P", entries: [ent("a"), empty], order: ["a", "e"] } as unknown as Project;
    expect(ids(p)).toEqual(["a", "e"]);
  });
  it("puts custom-header sections in sidebar order, and an unknown group id under Manuscript", () => {
    const p = {
      id: "P",
      groups: [{ id: "g1", title: "Part Two" }],
      sidebarOrder: ["g1", "manuscript", "fragments", "research"],
      entries: [ent("m1"), ent("x1", "section", "g1"), ent("u1", "section", "gone"), ent("m2"), ent("f1", "fragment")],
      order: ["m1", "x1", "u1", "f1", "m2"],
    } as unknown as Project;
    // g1 is first in the sidebar; "gone" is no header, so u1 stays under Manuscript in its place.
    expect(ids(p)).toEqual(["x1", "m1", "u1", "m2"]);
  });
  it("an empty project gives no sections", () => {
    expect(ids({ id: "P", entries: [], order: [] } as unknown as Project)).toEqual([]);
  });
});

describe("scrollState (SC-5)", () => {
  // The review's precedence table; the first row that matches wins:
  //   1. not wanted (or the definition withdrawn: scrollWanted is false)        -> "off"
  //   2. not writing (Read, Comments, Bibliography), or a version shown/compared -> "inactive"
  //   3. two or more writing panes                                               -> "paused"
  //   4. the sole writer holds a fragment                                        -> "inactive"
  //   5. otherwise: one manuscript writer, alone or with History, Research,
  //      Fragments or a PDF beside (none of them an input)                       -> "on"
  const base = { wanted: true, writing: true, preview: false, writingPanes: 1, activeKind: "section" as Entry["kind"] | undefined };
  const at = (patch: Partial<typeof base>): ScrollState => scrollState({ ...base, ...patch });

  it("row 1: not wanted is off, whatever else is set", () => {
    expect(at({ wanted: false })).toBe("off");
    expect(at({ wanted: false, writing: false, preview: true, writingPanes: 3, activeKind: "fragment" })).toBe("off");
    // The withdrawn definition reaches scrollState as wanted = false.
    const stored = { id: "P", entries: [], order: [], settings: { [SCROLL_SETTING_ID]: true } } as unknown as Project;
    expect(at({ wanted: scrollWanted(stored, []) })).toBe("off");
  });
  it("row 2: Read, Comments or Bibliography (not writing) is inactive, even with two writing panes", () => {
    expect(at({ writing: false })).toBe("inactive");
    expect(at({ writing: false, writingPanes: 2 })).toBe("inactive");
  });
  it("row 2: a version shown or compared is inactive, even with two writing panes or a fragment", () => {
    expect(at({ preview: true })).toBe("inactive");
    expect(at({ preview: true, writingPanes: 2 })).toBe("inactive");
    expect(at({ preview: true, activeKind: "fragment" })).toBe("inactive");
  });
  it("row 3: two or more writing panes pause it, even with a fragment active", () => {
    expect(at({ writingPanes: 2 })).toBe("paused");
    expect(at({ writingPanes: 3 })).toBe("paused");
    expect(at({ writingPanes: 2, activeKind: "fragment" })).toBe("paused");
  });
  it("row 4: the sole writer holding a fragment is inactive", () => {
    expect(at({ activeKind: "fragment" })).toBe("inactive");
  });
  it("row 5: one manuscript writer is on (alone, a custom-header section, History, Research, Fragments or a PDF beside)", () => {
    // History, Research, Fragments and a PDF beside are not inputs: App passes the same values as alone
    // (writing true, no preview, one writing pane: a PDF pane is not a writing pane).
    expect(at({})).toBe("on");
  });
});
