import { afterEach, describe, expect, it, vi } from "vitest";
import { listedShortcutActions, shortcutActions, updateShortcutSet, checkOverrides, resolveChord } from "./store";

const HIDDEN = [
  "format.alignLeft",
  "format.alignCenter",
  "format.alignRight",
  "format.alignJustify",
  "format.colour.red",
  "format.highlight.yellow",
  "format.clearColour",
  "format.clearHighlight",
];

describe("listedShortcutActions", () => {
  it("leaves out the colour, highlight and align actions but shortcutActions keeps them", () => {
    const listed = listedShortcutActions().map((a) => a.id);
    const all = shortcutActions().map((a) => a.id);
    for (const id of HIDDEN) {
      expect(all, id).toContain(id);
      expect(listed, id).not.toContain(id);
    }
    expect(listed).toContain("bold");
  });

  it("still loads a saved key on a hidden action", () => {
    const chord = { key: "l", meta: true, alt: true };
    const { kept, refused } = checkOverrides({ "format.alignCenter": chord });
    expect(refused).toEqual([]);
    expect(kept["format.alignCenter"]).toEqual(chord);
  });

  it("refuses that same key for another action, naming the hidden one", () => {
    const chord = { key: "l", meta: true, alt: true };
    const result = updateShortcutSet(
      { type: "change", id: "focusMode", chord },
      { "format.alignCenter": chord },
      vi.fn(),
    );
    expect(result.refused).toEqual(["focusMode: That shortcut is taken by Align centre."]);
  });
});

describe("Ctrl+Y, on the Mac Cmd+Y", () => {
  const ctrlY = { key: "y", ctrl: true };
  const press = { key: "y", code: "KeyY", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false } as KeyboardEvent;
  const on = (platform: string) => vi.stubGlobal("navigator", { platform });
  afterEach(() => vi.unstubAllGlobals());

  it("is Redo's: it cannot be given to another action", () => {
    on("Linux x86_64");
    const write = vi.fn();
    // What Settings records for the press: off the Mac, Ctrl is read as Command.
    for (const chord of [{ key: "y", meta: true }, ctrlY]) {
      const result = updateShortcutSet({ type: "change", id: "toggleCommentView", chord }, {}, write);
      expect(result.refused).toEqual(["toggleCommentView: That shortcut is taken by Redo."]);
    }
    expect(write).not.toHaveBeenCalled();
  });

  it("saved on another action from before is dropped, as any refused one is", () => {
    on("Win32");
    const { kept, refused } = checkOverrides({ toggleCommentView: { key: "y", meta: true } });
    expect([kept, refused]).toEqual([{}, ["toggleCommentView: That shortcut is taken by Redo."]]);
    expect(resolveChord(press, kept)).toBeNull();
  });

  it("is Redo's on the Mac too, but one given away before stays; with Shift or Alt it is free", () => {
    on("MacIntel");
    expect(updateShortcutSet({ type: "change", id: "toggleCommentView", chord: { key: "y", meta: true } }, {}, vi.fn()).refused)
      .toEqual(["toggleCommentView: That shortcut is taken by Redo."]);
    expect(checkOverrides({ toggleCommentView: { key: "y", meta: true } }).refused).toEqual([]);
    on("Win32");
    for (const more of [{ shift: true }, { alt: true }])
      expect(checkOverrides({ toggleCommentView: { key: "y", meta: true, ...more } }).refused).toEqual([]);
  });
});
