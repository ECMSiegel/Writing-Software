import { afterEach, describe, expect, it, vi } from "vitest";
import { sameChord } from "../shortcuts/chords";
import { readShortcuts, resolveChord, setShortcutOverrides, getShortcutOverrides } from "../shortcuts/store";
import { actionsFor, allActions, behindDialog, chordFor, defineAction, getAction, hintFor, hintForLabel, labelWithHint, runAction } from "./registry";
import type { AppContext } from "./context";
import { matchTier } from "../search/match";
import { EVERYDAY_WORDS, wordsFor } from "../search/words";

const memory = (initial?: string) => {
  let v = initial ?? null;
  return { getItem: () => v, setItem: (_k: string, x: string) => { v = x; } };
};

describe("behind a dialog", () => {
  /** The page with these dialogs over it: "preview" is the PDF preview's window, any other a plain one. */
  const over = (...dialogs: string[]) => vi.stubGlobal("document", {
    querySelectorAll: (s: string) => (s === '[aria-modal="true"]' ? dialogs.map((d) => ({ matches: (c: string) => c === ".dialog-preview" && d === "preview" })) : []),
  });
  afterEach(() => vi.unstubAllGlobals());

  it("nothing runs that changes the project or opens something out of sight, from a key or from the menu bar", () => {
    const app = { togglePalette: vi.fn(), newSection: vi.fn(), openExport: vi.fn(), findInProject: vi.fn(), save: vi.fn() };
    const ctx = { project: {}, app } as unknown as AppContext;
    const run = () => ["commandPalette", "newSection", "exportDocument", "findInProject", "save"].map((id) => runAction(id, ctx));
    for (const dialogs of [["preview"], ["Settings"], ["Settings", "preview"]]) {
      over(...dialogs);
      expect(run(), dialogs.join()).toEqual([false, false, false, false, true]);
    }
    over();
    expect(run()).toEqual([true, true, true, true, true]);
    expect(app.newSection).toHaveBeenCalledTimes(1);
  });

  it("the short list that goes on working: everything else is greyed in the menu bar too", () => {
    const works = () => allActions().filter((a) => !behindDialog(a.id)).map((a) => a.id).sort();
    const always = ["help.userGuide", "openSettings", "pasteWithoutFormatting", "save", "toggleAppearance"];
    const setup = allActions().map((a) => a.id).filter((id) => id.startsWith("documentSetup"));
    over("Settings");
    expect(works()).toEqual([...always, "zoomIn", "zoomOut"].sort());
    over("preview"); // Document setup shuts the preview first; the zoom would make its pages old
    expect(works()).toEqual([...always, ...setup].sort());
    over("preview", "Settings");
    expect(works()).toEqual(always);
    over();
    expect(works()).toHaveLength(allActions().length);
  });
});

describe("actions list order", () => {
  it("lists whole groups together in a fixed group order, then by order", () => {
    const order: string[] = ["File", "Edit", "View", "Insert", "Format", "Go", "Window", "Help"];
    const groups: string[] = allActions().map((a) => a.group);
    const seen = groups.filter((g, i) => groups.indexOf(g) === i);
    expect(seen).toEqual(order.filter((g) => seen.includes(g)));
    expect(groups.map((g) => order.indexOf(g))).toEqual([...groups.map((g) => order.indexOf(g))].sort((a, b) => a - b));
  });
});

describe("actions list", () => {
  it("declares every action once, with the twelve that existed before", () => {
    for (const id of ["focusMode", "focusToolbar", "keepAsFragment", "insertPageBreak", "save", "snapshot",
      "exportDocument", "newSection", "findInProject", "toggleSidebar", "toggleAppearance", "commandPalette"])
      expect(getAction(id), id).toBeDefined();
  });
  it("finds every action by its own name, as listed and as the menus word it", () => {
    for (const a of allActions())
      for (const name of [a.label, a.menuLabel ?? a.label])
        expect(matchTier(name, [name]), a.id).toBe(1);
  });
  it("finds a command first by its own name, and never another through its everyday words", () => {
    const named = (id: string) => { const a = getAction(id); return a ? [a.label, a.menuLabel ?? a.label, a.group] : []; };
    const answers = (id: string, name: string) =>
      matchTier(name, [...named(id), ...(getAction(id)?.words ?? []), ...wordsFor(id)]) === 1;
    const ids = allActions().map((a) => a.id);
    // Actions still to come are checked too; a setting is never listed beside commands.
    const all = [...new Set([...ids, ...Object.keys(EVERYDAY_WORDS).filter((key) => !key.startsWith("setting:"))])];
    for (const id of ids)
      for (const name of named(id).slice(0, 2)) {
        // Whatever the order: a command used lately is listed above the rest.
        const byWords = all.filter((other) => other !== id && answers(other, name) && matchTier(name, named(other)) !== 1);
        expect(byWords, name).toEqual([]);
        // "Replace" is a button of the open find bar; "Find and replace" comes before it by its own name.
        if (id !== "edit.findShowReplace") expect(named(ids.find((other) => answers(other, name))!), id).toContain(name);
      }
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
  it("gives Strikethrough, Move to Fragments and Comment the keys Docs uses, and Take snapshot Option+Cmd+S", () => {
    expect(resolveChord({ key: "x", code: "", metaKey: true, shiftKey: true, altKey: false, ctrlKey: false }, {})).toBe("strikethrough");
    expect(resolveChord({ key: "s", code: "", metaKey: true, shiftKey: true, altKey: false, ctrlKey: false }, {})).toBeNull();
    expect(resolveChord({ key: "s", code: "", metaKey: true, shiftKey: false, altKey: true, ctrlKey: false }, {})).toBe("snapshot");
    expect(chordFor("strikethrough")).toEqual({ key: "x", meta: true, shift: true });
    expect(hintFor("keepAsFragment")).toBe("⇧⌘M");
    expect(hintFor("commentOnSelection")).toBe("⌥⌘M");
  });
  it("has the comment actions: the view's toggle on Option+Shift+Cmd+M, the other four with no key", () => {
    for (const id of ["toggleShowResolved", "nextComment", "previousComment", "editComment"]) expect(getAction(id)!.defaultChord, id).toBeUndefined();
    expect(resolveChord({ key: "Â", code: "KeyM", metaKey: true, shiftKey: true, altKey: true, ctrlKey: false }, {})).toBe("toggleCommentView");
    const project = (resolved: boolean) => ({ project: { entries: [{ id: "s" }], order: ["s"], annotations: [{ id: "c", entryId: "s", resolved }] } }) as unknown as AppContext;
    const enabled = (id: string, c: AppContext) => getAction(id)!.enabled!(c);
    const none = { project: null } as unknown as AppContext;
    expect(["toggleCommentView", "toggleShowResolved", "nextComment", "previousComment", "editComment"].map((id) => enabled(id, none))).toEqual([false, false, false, false, false]);
    // A ticked comment only: Show resolved is there, with no open comment; there is nowhere to walk to.
    expect([enabled("toggleShowResolved", project(true)), enabled("nextComment", project(true)), enabled("previousComment", project(true))]).toEqual([true, false, false]);
    expect([enabled("toggleShowResolved", project(false)), enabled("nextComment", project(false)), enabled("previousComment", project(false))]).toEqual([false, true, true]);
    expect(enabled("toggleCommentView", project(false))).toBe(true);
  });
  it("keeps default action chords unique", () => {
    const keyed = allActions().filter((a) => a.defaultChord);
    for (const a of keyed)
      expect(keyed.filter((b) => sameChord(b.defaultChord!, a.defaultChord!)), a.id).toHaveLength(1);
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
  it("offers Move to Fragments and Comment on selection only where the writer's toolbar does", () => {
    const writer = (section: boolean, paragraph: boolean) => ({ writer: {
      canKeepAsFragment: () => section && paragraph, canComment: () => paragraph } }) as unknown as AppContext;
    const keep = getAction("keepAsFragment")!.enabled!;
    const comment = getAction("commentOnSelection")!.enabled!;
    expect(keep({} as AppContext)).toBe(false);
    expect(keep(writer(true, true))).toBe(true);
    expect(keep(writer(false, true))).toBe(false); // a fragment: no Move to Fragments
    expect(keep(writer(true, false))).toBe(false); // nothing to move
    expect(comment(writer(false, true))).toBe(true);
    expect(comment(writer(true, false))).toBe(false); // nothing to comment on
  });
});
