import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";
import * as keys from "./pageKeys";
import { deleteAcrossBreak } from "./pageKeys";
import * as pagination from "./pagination";
import * as state from "./pageState";

describe("page keys and state moved out of pagination.ts", () => {
  it("pagination.ts re-exports the same functions", () => {
    expect(pagination.clickSpacer).toBe(keys.clickSpacer);
    expect(pagination.menuPositionInCell).toBe(keys.menuPositionInCell);
  });
  it("pagination.ts re-exports the same plugin key", () => {
    expect(pagination.paginationKey).toBe(state.paginationKey);
  });
  it("the two key handlers wired into handleKeyDown are exported by pageKeys.ts", () => {
    expect(typeof keys.arrowAcrossGap).toBe("function");
    expect(typeof keys.deleteAcrossBreak).toBe("function");
    expect(typeof keys.charRect).toBe("function");
  });
});

describe("deleteAcrossBreak walks up out of quotes and list items", () => {
  const p = (text: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
  const brk = { type: "pageBreak" };
  const quote = (...c: unknown[]) => ({ type: "blockquote", content: c });
  const item = (...c: unknown[]) => ({ type: "listItem", content: c });
  const list = (...i: unknown[]) => ({ type: "bulletList", content: i });

  /** Runs the key with the caret at the `n`th occurrence of text `at` plus `offset`; returns the resulting doc JSON or null when not handled. */
  function press(key: string, content: unknown[], at: string, offset: number) {
    const schema = getSchema(documentExtensions());
    const doc = schema.nodeFromJSON({ type: "doc", content });
    let found = -1;
    doc.descendants((n, pos) => {
      if (found < 0 && n.isText && n.text === at) found = pos + offset;
    });
    let state = EditorState.create({ doc, selection: TextSelection.create(doc, found) });
    const view = {
      dom: { closest: () => ({}) },
      get state() {
        return state;
      },
      dispatch(tr: Transaction) {
        state = state.apply(tr);
      },
    };
    const handled = deleteAcrossBreak(view as never, { key } as KeyboardEvent);
    return handled ? JSON.stringify(state.doc.toJSON()).includes("pageBreak") : null;
  }

  it("(a) Backspace at the start of a quote after a break removes the break", () => {
    expect(press("Backspace", [p("one"), brk, quote(p("quoted"), p("more"))], "quoted", 0)).toBe(false);
  });
  it("(b) Backspace at the start of the first list item after a break removes the break", () => {
    expect(press("Backspace", [p("one"), brk, list(item(p("first")), item(p("second")))], "first", 0)).toBe(false);
  });
  it("(c) Delete at the end of a quote before a break removes the break", () => {
    expect(press("Delete", [quote(p("quoted"), p("last")), brk, p("two")], "last", 4)).toBe(false);
  });
  it("(d) Backspace mid-paragraph is not handled", () => {
    expect(press("Backspace", [p("one"), brk, quote(p("quoted"))], "quoted", 3)).toBeNull();
  });
  it("(e) Backspace at the start of the second item is not handled", () => {
    expect(press("Backspace", [p("one"), brk, list(item(p("first")), item(p("second")))], "second", 0)).toBeNull();
  });
  it("Backspace at the start of the second quote paragraph is not handled", () => {
    expect(press("Backspace", [p("one"), brk, quote(p("quoted"), p("more"))], "more", 0)).toBeNull();
  });
});

describe("nextGoal", () => {
  it("keeps the first column through a run of vertical keys", () => {
    expect(keys.nextGoal(null, "ArrowDown", false, 400)).toBe(400);
    expect(keys.nextGoal(400, "ArrowDown", false, 120)).toBe(400);
    expect(keys.nextGoal(400, "ArrowUp", false, 120)).toBe(400);
  });
  it("starts again when the selection was changed by something else", () => {
    expect(keys.nextGoal(400, "ArrowDown", true, 120)).toBe(120);
  });
  it("a bare modifier key changes nothing", () => {
    expect(keys.nextGoal(400, "Shift", false, 120)).toBe(400);
    expect(keys.nextGoal(null, "Meta", false, 120)).toBeNull();
  });
  it("forgets the column on any other key", () => {
    expect(keys.nextGoal(400, "ArrowLeft", false, 120)).toBeNull();
    expect(keys.nextGoal(400, "a", false, 120)).toBeNull();
  });
  it("forgets the column on Enter and Backspace", () => {
    expect(keys.nextGoal(400, "Enter", false, 120)).toBeNull();
    expect(keys.nextGoal(400, "Backspace", false, 120)).toBeNull();
  });
  it("forgets the column on a vertical key with Alt, Meta or Control held", () => {
    expect(keys.nextGoal(400, "ArrowDown", false, 120, true)).toBeNull();
    expect(keys.nextGoal(null, "ArrowUp", false, 0, true)).toBeNull();
    expect(keys.nextGoal(400, "ArrowDown", true, 120, true)).toBeNull();
  });
  it("after a selection change by the page, the next vertical key starts from the caret", () => {
    expect(keys.nextGoal(null, "ArrowUp", true, 90)).toBe(90);
    expect(keys.nextGoal(400, "ArrowUp", true, 90)).toBe(90);
  });
});

describe("arrowAcrossGap leaves a table row spacer to the table plugin (card RP-9)", () => {
  // Node has no DOM: arrowAcrossGap asks `instanceof HTMLElement` of the spacer's neighbours.
  class FakeElement {
    constructor(readonly getBoundingClientRect: () => object) {}
  }
  beforeEach(() => void vi.stubGlobal("HTMLElement", FakeElement));
  afterEach(() => void vi.unstubAllGlobals());
  const schema = getSchema(documentExtensions());
  const doc = schema.nodeFromJSON({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }, { type: "paragraph", content: [{ type: "text", text: "two" }] }],
  });

  /** A view with the caret on the line just above a drawn spacer of the given tag; the spacer is 80 px tall. */
  function press(tag: string, key = "ArrowDown", shift = false) {
    // Down: the caret line ends at the gap's top (100); Up: it starts at the gap's bottom (180).
    const caret = key === "ArrowDown" ? { left: 10, top: 80, bottom: 100 } : { left: 10, top: 182, bottom: 202 };
    const spacer = {
      tagName: tag,
      dataset: {} as Record<string, string>,
      getBoundingClientRect: () => ({ top: 100, bottom: 180, height: 80 }),
      previousElementSibling: new FakeElement(() => ({ bottom: 100 })),
      nextElementSibling: new FakeElement(() => ({ top: 180 })),
    };
    const dispatched: unknown[] = [];
    const state = EditorState.create({ doc, selection: TextSelection.create(doc, 2) });
    const view = {
      dom: { addEventListener() {}, querySelectorAll: () => [spacer] },
      state,
      coordsAtPos: () => caret,
      posAtCoords: () => ({ pos: 6, inside: -1 }),
      dispatch: (tr: unknown) => dispatched.push(tr),
    };
    const handled = keys.arrowAcrossGap(view as never, { key, shiftKey: shift } as KeyboardEvent);
    return { handled, dispatched: dispatched.length };
  }

  it("moves the caret itself across a block spacer (the control: the same geometry with a div)", () => {
    expect(press("DIV")).toEqual({ handled: true, dispatched: 1 });
    expect(press("DIV", "ArrowUp")).toEqual({ handled: true, dispatched: 1 });
  });
  it("does nothing across a row spacer, for Down, Shift+Down and Up", () => {
    expect(press("TR")).toEqual({ handled: false, dispatched: 0 });
    expect(press("TR", "ArrowDown", true)).toEqual({ handled: false, dispatched: 0 });
    expect(press("TR", "ArrowUp")).toEqual({ handled: false, dispatched: 0 });
  });
});
