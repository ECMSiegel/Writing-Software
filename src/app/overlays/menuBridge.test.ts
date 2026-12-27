import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppContext } from "../../actions/context";
import { historyClick } from "./MenuBridge";

// Edit > Undo and Redo of the Mac's menu bar, by what has the keyboard.
const at = (inside: string[], field = false) => {
  const el = {
    closest: (selector: string) => (inside.some((s) => selector.includes(s)) || (field && selector.includes("textarea")) ? el : null),
    matches: (selector: string) => !field && selector === ".writing-surface",
  };
  return el;
};
function click(id: "edit.undo" | "redo", focus: unknown, dialogs: unknown[] = []) {
  const execCommand = vi.fn();
  vi.stubGlobal("document", { activeElement: focus, execCommand, querySelectorAll: () => dialogs });
  const ctx = { performUndo: vi.fn(), performRedo: vi.fn() };
  historyClick(id, ctx as unknown as AppContext);
  return { undo: ctx.performUndo.mock.calls, redo: ctx.performRedo.mock.calls, field: execCommand.mock.calls };
}
afterEach(() => void vi.unstubAllGlobals());

describe("a click on Edit > Undo or Redo", () => {
  it.each([["the writing", at([".writing-surface"])], ["a toolbar panel's button", at(['[role="dialog"]', "[data-toolbar-panel]"])]])(
    "with the keyboard in %s it is one press of the project's undo", (_where, focus) => {
      expect(click("edit.undo", focus)).toEqual({ undo: [[]], redo: [], field: [] });
      expect(click("redo", focus)).toEqual({ undo: [], redo: [[]], field: [] });
    });

  it("a text field keeps its own", () => {
    expect(click("edit.undo", at([], true))).toEqual({ undo: [], redo: [], field: [["undo"]] });
    expect(click("redo", at(['[role="dialog"]'], true))).toEqual({ undo: [], redo: [], field: [["redo"]] });
  });

  it("behind an open dialog nothing is taken back", () => {
    expect(click("edit.undo", at(['[role="dialog"]']))).toEqual({ undo: [], redo: [], field: [] });
    // Nor with the keyboard on the page itself, as after a press beside the dialog.
    expect(click("edit.undo", null, [{}])).toEqual({ undo: [], redo: [], field: [] });
    expect(click("edit.undo", at([], true), [{}]).field).toEqual([["undo"]]);
  });
});
