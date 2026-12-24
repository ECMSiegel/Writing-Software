import { describe, expect, it } from "vitest";
import { toolbarHidden } from "../settings/defs/toolbar";
import { chordFor, readShortcuts, SHORTCUTS_KEY } from "../shortcuts/store";
import { configuredToolbarOrder, toolbarGroups } from "./registry";

const WAS_TOOLBAR_ORDER = [
  "history", "zoom", "paragraph", "font", "size", "marks", "colour", "align", "insert",
  "lists", "indent", "spacing", "view", "outline", "aids", "setup", "commentView", "more", "comment",
  "fragments",
];

describe("toolbarGroups with a saved order", () => {
  const ids = (order: string[], hidden: string[] = []) => toolbarGroups(order, hidden).map((g) => g.id);
  it("puts a group missing from the saved order after its default left neighbour", () => {
    const saved = WAS_TOOLBAR_ORDER.filter((id) => id !== "more" && id !== "colour");
    const result = ids(saved);
    expect(result.indexOf("colour")).toBe(result.indexOf("marks") + 1);
    expect(result.slice(-2)).toEqual(["comment", "fragments"]);
  });
  it("follows a moved neighbour", () => {
    const saved = ["font", "history", "zoom", "paragraph", "size", "marks", "insert", "lists", "indent",
      "spacing", "view", "outline", "aids", "setup", "comment", "fragments"];
    const result = ids(saved);
    expect(result.indexOf("colour")).toBe(result.indexOf("marks") + 1);
    expect(result.indexOf("align")).toBe(result.indexOf("colour") + 1);
  });
});

// K4: the "right" group (Comment and Keep as fragment) became two, `comment` and `fragments`.
describe("a toolbar saved before Comment and Move to Fragments were two groups", () => {
  const without = (order: string[]) => toolbarGroups(order, []).map((g) => g.id);
  const OLD = ["history", "zoom", "paragraph", "font", "size", "marks", "colour", "align", "insert",
    "lists", "indent", "spacing", "view", "outline", "aids", "setup", "comment", "fragments"];
  it("puts both after their left neighbour, More still before them", () => {
    expect(without(OLD).slice(-3)).toEqual(["setup", "comment", "fragments"]);
    expect(without(OLD)).not.toContain("right");
    expect(configuredToolbarOrder(OLD, []).slice(-4)).toEqual(["setup", "more", "comment", "fragments"]);
  });
  it("keeps them where the writer had moved the old group, not where they stand by default", () => {
    const moved = ["history", "right", "zoom", ...OLD.filter((id) => !["history", "right", "zoom"].includes(id))];
    expect(without(moved).slice(0, 4)).toEqual(["history", "comment", "fragments", "zoom"]);
  });
  it("hides what the writer hid and nothing else", () => {
    const hidden = toolbarHidden.parse!(["right", "zoom", "history"])!;
    const shown = toolbarGroups(OLD, hidden).map((g) => g.id);
    expect(shown).not.toContain("zoom");
    expect(shown).toEqual(expect.arrayContaining(["history", "comment", "fragments"]));
  });
  it("lets the writer hide either of the two", () => {
    const hidden = toolbarHidden.parse!(["comment", "fragments"])!;
    const shown = toolbarGroups(OLD, hidden).map((g) => g.id);
    expect(shown).not.toContain("comment");
    expect(shown).not.toContain("fragments");
  });
  it("keeps a key the writer set on Move to Fragments", () => {
    const chord = { key: "k", meta: true, ctrl: true };
    const kept = readShortcuts({ getItem: (k) => (k === SHORTCUTS_KEY ? JSON.stringify({ keepAsFragment: chord }) : null) });
    expect(kept.keepAsFragment).toEqual(chord);
    expect(chordFor("keepAsFragment", kept)).toEqual(chord);
  });
});

describe("a toolbar saved before the Link group merged into Insert", () => {
  it("drops the old link id without moving anything else", () => {
    const saved = ["history", "lists", "link", "insert", "zoom", "paragraph", "font", "size", "marks",
      "colour", "align", "indent", "spacing", "view", "outline", "aids", "setup", "comment", "fragments"];
    const result = toolbarGroups(saved, []).map((g) => g.id);
    expect(result).not.toContain("link");
    expect(result).toEqual(saved.filter((id) => id !== "link"));
  });
  it("ignores a saved hidden link id and keeps Insert shown", () => {
    const saved = WAS_TOOLBAR_ORDER.filter((id) => id !== "more");
    const hidden = toolbarHidden.parse!(["link", "zoom"])!;
    const result = toolbarGroups(saved, hidden).map((g) => g.id);
    expect(result).not.toContain("zoom");
    expect(result).toContain("insert");
    expect(result).toContain("lists");
  });
});

describe("Customise toolbar labels", () => {
  it("has a real label for every registered group", async () => {
    const { LABELS } = await import("./CustomiseToolbar");
    for (const g of toolbarGroups()) expect(LABELS[g.id], g.id).toBeTruthy();
  });
});

// C13: a group that is off until the writer ticks it. `toolbar.hidden` holds the boxes that were changed.
describe("the optional Comment view group", () => {
  const all = WAS_TOOLBAR_ORDER.filter((id) => id !== "more");
  const ids = (hidden: string[]) => toolbarGroups(all, toolbarHidden.parse!(hidden)!).map((g) => g.id);
  it("is off with nothing changed, and with a list saved before it existed", () => {
    expect(ids([])).not.toContain("commentView");
    expect(ids(["zoom"])).not.toContain("commentView");
  });
  it("is on once its box was ticked, and Zoom is hidden as before", () => {
    expect(ids(["commentView"])).toContain("commentView");
    expect(ids(["commentView", "zoom"])).not.toContain("zoom");
    expect(ids(["zoom"])).not.toContain("zoom");
  });
});
