import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppContext } from "../actions/context";
import { getAction } from "../actions/registry";
import { pasteWithoutFormatting } from "./pastePlain";

const clip = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("../native/clipboard", () => ({ runClipboard: clip.run }));

/** What has the focus. No screen here: it answers only the three questions the action asks. */
function focused(kind: "writing" | "fragment" | "field" | "dialog button" | "button" | "palette box", dialogs: unknown[] = []) {
  const editable = kind === "writing" || kind === "fragment";
  const el = {
    dispatchEvent: vi.fn((_event: { clipboardData: { getData(type: string): string } }) => false),
    matches: (selector: string): boolean =>
      (kind === "writing" && selector.includes(".writing-surface")) || (kind === "fragment" && selector.includes(".fragment-text")),
    closest: (selector: string) =>
      ((editable || kind === "field" || kind === "palette box") && selector.includes("textarea")) ||
      ((kind === "dialog button" || kind === "palette box") && selector === '[role="dialog"]') ||
      (kind === "palette box" && selector === ".command-palette") ? el : null,
  };
  vi.stubGlobal("document", { activeElement: el, body: el, execCommand: vi.fn(), querySelectorAll: () => dialogs });
  return el;
}

let ctx: AppContext;
let focus: ReturnType<typeof vi.fn>;
let notify: ReturnType<typeof vi.fn>;
beforeEach(() => {
  focus = vi.fn();
  notify = vi.fn();
  clip.run.mockReset();
  ctx = { editor: { view: { focus } }, notify } as unknown as AppContext;
});
afterEach(() => vi.unstubAllGlobals());

describe("Paste without formatting", () => {
  it("is an Edit action of the writing, on Shift+Cmd+V, which cannot be changed", () => {
    const action = getAction("pasteWithoutFormatting")!;
    expect(action).toMatchObject({ defaultChord: { key: "v", meta: true, shift: true }, fixedChord: true });
    expect(action.enabled!(ctx)).toBe(true);
    expect(action.enabled!({ ...ctx, editor: null })).toBe(false);
  });

  it("pastes plain once, after giving the writing the focus it did not have", async () => {
    focused("button");
    await pasteWithoutFormatting(ctx);
    expect(clip.run.mock.calls).toEqual([["pastePlain", {}]]);
    expect(focus).toHaveBeenCalledOnce();
    expect(focus.mock.invocationCallOrder[0]).toBeLessThan(clip.run.mock.invocationCallOrder[0]);
  });

  it("puts nothing into the writing behind a dialog, with the keyboard on the page itself", async () => {
    focused("button", [{}]);
    await pasteWithoutFormatting(ctx);
    expect(focus).not.toHaveBeenCalled();
    expect(clip.run.mock.calls).toEqual([["paste", {}]]);
  });

  it("does the same from the command palette's box, which is nobody's field", async () => {
    focused("palette box");
    await pasteWithoutFormatting(ctx);
    expect(clip.run.mock.calls).toEqual([["pastePlain", {}]]);
    expect(focus).toHaveBeenCalledOnce();
  });

  it("does not focus the writing when the palette's former text field is gone", async () => {
    focused("palette box");
    await pasteWithoutFormatting(ctx, { openedFromTextField: true, openerConnected: false });
    expect(focus).not.toHaveBeenCalled();
    expect(clip.run.mock.calls).toEqual([["pastePlain", { refuseTarget: true }]]);
  });

  it("leaves the focus where it is in the writing, a Fragment too", async () => {
    for (const kind of ["writing", "fragment"] as const) {
      clip.run.mockReset();
      focused(kind);
      await pasteWithoutFormatting(ctx);
      expect(clip.run.mock.calls, kind).toEqual([["pastePlain", {}]]);
    }
    expect(focus).not.toHaveBeenCalled();
  });

  it("gives a text field, or a dialog, an ordinary paste", async () => {
    for (const kind of ["field", "dialog button"] as const) {
      clip.run.mockReset();
      focused(kind);
      await pasteWithoutFormatting(ctx);
      expect(clip.run.mock.calls, kind).toEqual([["paste", {}]]);
    }
    expect(focus).not.toHaveBeenCalled();
  });

  it("says why when the paste is refused", async () => {
    focused("writing");
    clip.run.mockRejectedValue(new Error("The browser did not allow paste from the menu."));
    await pasteWithoutFormatting(ctx);
    expect(notify.mock.calls).toEqual([["The browser did not allow paste from the menu."]]);
  });
});

describe("with the real clipboard code, on a stand-in browser", () => {
  beforeEach(async () => {
    const real = await vi.importActual<typeof import("../native/clipboard")>("../native/clipboard");
    clip.run.mockImplementation(real.runClipboard);
    vi.stubGlobal("DataTransfer", class {
      private parts: Record<string, string> = {};
      setData(type: string, value: string) { this.parts[type] = value; }
      getData(type: string) { return this.parts[type] ?? ""; }
    });
    vi.stubGlobal("ClipboardEvent", class {
      clipboardData: unknown;
      constructor(_type: string, init: { clipboardData: unknown }) { this.clipboardData = init.clipboardData; }
    });
  });

  it("an ordinary paste where the look cannot be read pastes nothing and says which key does", async () => {
    const readText = vi.fn(async () => "words");
    vi.stubGlobal("navigator", { clipboard: { readText } });
    const field = focused("field");
    await pasteWithoutFormatting(ctx);
    expect(notify.mock.calls[0][0]).toContain("to paste with its look");
    expect(field.dispatchEvent).not.toHaveBeenCalled();
    expect(readText).not.toHaveBeenCalled();
  });

  it("an ordinary paste carries the html that was copied", async () => {
    const parts: Record<string, string> = { "text/html": "<p><strong>bold</strong></p>", "text/plain": "bold" };
    const item = { types: Object.keys(parts), getType: async (type: string) => ({ text: async () => parts[type] }) };
    vi.stubGlobal("navigator", { clipboard: { read: async () => [item] } });
    const field = focused("field");
    await pasteWithoutFormatting(ctx);
    expect(field.dispatchEvent.mock.calls[0][0].clipboardData.getData("text/html")).toBe(parts["text/html"]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("an empty clipboard still reaches the writing, which says there are no words", async () => {
    vi.stubGlobal("navigator", { clipboard: { readText: async () => "" } });
    const writing = focused("writing");
    await pasteWithoutFormatting(ctx);
    expect(writing.dispatchEvent).toHaveBeenCalledOnce();
    expect(writing.dispatchEvent.mock.calls[0][0].clipboardData.getData("text/plain")).toBe("");
  });
});
