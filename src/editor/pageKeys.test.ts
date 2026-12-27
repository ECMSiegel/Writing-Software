import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";
import * as keys from "./pageKeys";
import { deleteAcrossBreak } from "./pageKeys";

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
  it("forgets the column on a vertical key with Alt, Meta or Control held", () => {
    expect(keys.nextGoal(400, "ArrowDown", false, 120, true)).toBeNull();
    expect(keys.nextGoal(null, "ArrowUp", false, 0, true)).toBeNull();
    expect(keys.nextGoal(400, "ArrowDown", true, 120, true)).toBeNull();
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
  it("does nothing across a row spacer, for Down and Up", () => {
    expect(press("TR")).toEqual({ handled: false, dispatched: 0 });
    expect(press("TR", "ArrowUp")).toEqual({ handled: false, dispatched: 0 });
  });
});

describe("arrowAcrossGap stops on a blank line at a page break", () => {
  afterEach(() => void vi.unstubAllGlobals());
  const schema = getSchema(documentExtensions());
  const words = (text: string) => ({ type: "text", text });
  const p = (...content: unknown[]) => ({ type: "paragraph", content });

  /**
   * A stand-in page: `lines` are the lines from the top, as [the position a point on it gives, its top, its words]; the
   * gap is from 100 to 180. The caret is at `from` on the line at `caret`, and Up or Down is pressed.
   */
  function press(content: unknown[], lines: [number, number, string][], from: number, caret: number, key: "ArrowUp" | "ArrowDown") {
    const doc = schema.nodeFromJSON({ type: "doc", content });
    let state = EditorState.create({ doc, selection: TextSelection.create(doc, from) });
    // The DOM of it, flat: what charRect walks is the text in order.
    const texts = lines.filter(([, , text]) => text).map(([pos, top, text]) => ({ nodeType: 3, data: text, pos, top, parentElement: null }));
    const after = (pos: number) => texts.find((t) => t.pos >= pos - 1) ?? null;
    vi.stubGlobal("Node", { TEXT_NODE: 3 });
    vi.stubGlobal("NodeFilter", { SHOW_TEXT: 4 });
    vi.stubGlobal("HTMLElement", class {});
    vi.stubGlobal("document", {
      createTreeWalker: () => ({
        currentNode: null as unknown as { pos: number },
        nextNode() {
          return after(this.currentNode.pos);
        },
      }),
      createRange: () => {
        let at = 0;
        return {
          setStart: (node: { top: number }) => void (at = node.top),
          setEnd() {},
          getClientRects: () => [{ top: at, bottom: at + 20 }],
        };
      },
    });
    const view = {
      dom: { addEventListener() {}, querySelectorAll: () => [{ tagName: "DIV", dataset: { inline: "true" }, getBoundingClientRect: () => ({ top: 100, bottom: 180, height: 80 }) }] },
      get state() {
        return state;
      },
      domAtPos: (pos: number) => ({ node: { nodeType: 1, childNodes: [{ nodeType: 1, pos }], contains: () => false }, offset: 0 }),
      coordsAtPos: (pos: number) => {
        const top = lines.filter((line) => line[0] <= pos).at(-1)?.[1] ?? caret;
        return { left: 10, top, bottom: top + 20 };
      },
      posAtCoords: ({ top }: { top: number }) => ({ pos: lines.filter((line) => line[1] <= top).at(-1)![0], inside: -1 }),
      dispatch: (tr: Transaction) => void (state = state.apply(tr)),
    };
    expect(keys.arrowAcrossGap(view as never, { key } as KeyboardEvent)).toBe(true);
    return state.selection.head;
  }

  it("an empty paragraph, and an empty line between two Shift+Returns, above and below the break", () => {
    const br = { type: "hardBreak" };
    const paragraphs = [p(words("foot")), p(), p(words("next"))]; // the blank line is at 7, "next" at 9
    const broken = [p(words("foot"), br, br, words("next"))]; // the blank line is at 6, "next" at 7
    // Down from the foot of page 1: the blank line is first on page 2.
    expect(press(paragraphs, [[5, 80, "foot"], [7, 180, ""], [9, 200, "next"]], 5, 80, "ArrowDown")).toBe(7);
    expect(press(broken, [[5, 80, "foot"], [6, 180, ""], [7, 200, "next"]], 5, 80, "ArrowDown")).toBe(6);
    // Down from the line above a blank one that is last on page 1, then from that one: no line is passed.
    expect(press(broken, [[5, 60, "foot"], [6, 80, ""], [7, 180, "next"]], 5, 60, "ArrowDown")).toBe(6);
    expect(press(broken, [[5, 60, "foot"], [6, 80, ""], [7, 180, "next"]], 6, 80, "ArrowDown")).toBe(7);
    // Up from page 2: the blank line is last on page 1.
    expect(press(paragraphs, [[5, 60, "foot"], [7, 80, ""], [9, 180, "next"]], 9, 180, "ArrowUp")).toBe(7);
    expect(press(broken, [[5, 60, "foot"], [6, 80, ""], [7, 180, "next"]], 7, 180, "ArrowUp")).toBe(6);
    // WebKit answers that line with the place past its Shift+Return, which is drawn below the break.
    expect(press(broken, [[5, 60, "foot"], [7, 80, ""], [7, 180, "next"]], 7, 180, "ArrowUp")).toBe(6);
  });
});
