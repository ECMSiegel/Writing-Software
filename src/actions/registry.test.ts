import { describe, expect, it } from "vitest";
import { sameChord } from "../shortcuts/chords";
import { RESERVED, chordProblem, readShortcuts, resolveChord, setShortcutOverrides, getShortcutOverrides } from "../shortcuts/store";
import { actionsFor, allActions, chordFor, defineAction, getAction, hintFor, hintForLabel, labelWithHint, runAction } from "./registry";
import type { AppContext } from "./context";

const memory = (initial?: string) => {
  let v = initial ?? null;
  return { getItem: () => v, setItem: (_k: string, x: string) => { v = x; } };
};

describe("actions list order", () => {
  it("lists whole groups together in a fixed group order, then by order (T353 repair)", () => {
    const order: string[] = ["File", "Edit", "View", "Insert", "Format", "Go", "Window", "Help"];
    const groups: string[] = allActions().map((a) => a.group);
    const seen = groups.filter((g, i) => groups.indexOf(g) === i);
    expect(seen).toEqual(order.filter((g) => seen.includes(g)));
    expect(groups.map((g) => order.indexOf(g))).toEqual([...groups.map((g) => order.indexOf(g))].sort((a, b) => a - b));
  });
});

describe("actions list", () => {
  it("declares every action once, with the twelve that existed before", () => {
    const ids = allActions().map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["focusMode", "focusToolbar", "keepAsFragment", "insertPageBreak", "save", "snapshot",
      "exportDocument", "newSection", "findInProject", "toggleSidebar", "toggleAppearance", "commandPalette"])
      expect(getAction(id), id).toBeDefined();
  });
  it("refuses a second action with the same id", () => {
    expect(() => defineAction({ ...getAction("save")! })).toThrow(/twice/);
  });
  it("keeps today's keys, and only the editor-library keys are fixed", () => {
    expect(hintFor("snapshot")).toBe("⌥⌘S");
    expect(hintFor("focusMode")).toBe("⇧⌘F");
    expect(hintFor("bold")).toBe("⌘B");
    expect(hintFor("normalText")).toBe("⌥⌘0");
    expect(labelWithHint("bold")).toBe("Bold (⌘B)");
    expect(hintForLabel("Undo")).toBe("⌘Z");
    expect(getAction("insertPageBreak")?.fixedChord).toBe(true);
    expect(getAction("focusMode")?.fixedChord).toBeFalsy();
  });
  it("gives Strikethrough Shift+Cmd+S and Take snapshot Option+Cmd+S", () => {
    expect(resolveChord({ key: "s", code: "", metaKey: true, shiftKey: true, altKey: false, ctrlKey: false }, {})).toBe("strikethrough");
    expect(resolveChord({ key: "s", code: "", metaKey: true, shiftKey: false, altKey: true, ctrlKey: false }, {})).toBe("snapshot");
    expect(chordFor("strikethrough")).toEqual({ key: "s", meta: true, shift: true });
    const keyed = allActions().filter((a) => a.defaultChord);
    for (const a of keyed)
      expect(keyed.filter((b) => sameChord(b.defaultChord!, a.defaultChord!)), a.id).toHaveLength(1);
  });
  it("keeps default action chords unique", () => {
    const keyed = allActions().filter((a) => a.defaultChord);
    for (const a of keyed)
      expect(keyed.filter((b) => sameChord(b.defaultChord!, a.defaultChord!)), a.id).toHaveLength(1);
  });
  it("no rebindable default is a reserved chord", () => {
    for (const a of allActions().filter((x) => x.defaultChord && !x.fixedChord))
      expect(RESERVED.some((r) => sameChord(r, a.defaultChord!)), a.id).toBe(false);
  });
  it("clash detection sees fixed keys too", () => {
    expect(chordProblem("save", { key: "8", meta: true, shift: true }, {})).toBe("That shortcut is taken by Bullet list.");
  });
  it("a saved override still applies to an old id, and to the hint", () => {
    const stored = readShortcuts(memory('{"focusMode":{"key":"g","meta":true,"shift":true}}'));
    setShortcutOverrides(stored);
    expect(hintFor("focusMode")).toBe("⇧⌘G");
    expect(getShortcutOverrides().focusMode).toEqual({ key: "g", meta: true, shift: true });
    setShortcutOverrides({});
    expect(hintFor("focusMode")).toBe("⇧⌘F");
  });
  it("runAction skips a disabled action and passes the target", () => {
    let seen: unknown;
    defineAction({ id: "test:target", label: "Test", group: "Help", where: "app", target: "project",
      enabled: (c) => !!c.project, run: (_c, t) => { seen = t; } });
    const bare = { project: null } as unknown as AppContext;
    const open = { project: {} } as unknown as AppContext;
    expect(runAction("test:target", bare, { id: "p1" })).toBe(false);
    expect(runAction("test:target", open, { id: "p1" })).toBe(true);
    expect(seen).toEqual({ id: "p1" });
    expect(actionsFor("project").map((a) => a.id)).toContain("test:target");
    expect(runAction("nope", open)).toBe(false);
  });
  it("offers Keep as fragment and Comment on selection only where the writer's toolbar does (T353 repair 2)", () => {
    const writer = (section: boolean, paragraph: boolean) => ({ writer: {
      canKeepAsFragment: () => section && paragraph, canComment: () => paragraph } }) as unknown as AppContext;
    const keep = getAction("keepAsFragment")!.enabled!;
    const comment = getAction("commentOnSelection")!.enabled!;
    expect(keep({} as AppContext)).toBe(false);
    expect(keep(writer(true, true))).toBe(true);
    expect(keep(writer(false, true))).toBe(false); // a fragment: no Keep as fragment
    expect(keep(writer(true, false))).toBe(false); // nothing to move
    expect(comment(writer(false, true))).toBe(true);
    expect(comment(writer(true, false))).toBe(false); // nothing to comment on
  });
});
