import { afterEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import { NodeSelection, TextSelection, EditorState } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { applyArrival, flushArrival, requestArrival, trackPlace } from "./arrival";
import { documentExtensions } from "./extensions";
import { placeMemory } from "./placeMemory";
import { recordPlace } from "./restorePlace";

// No page here: one line at the top of the view, measured by hand.
vi.mock("../components/floating", () => ({ reportsUnzoomedRects: () => false, totalZoom: () => 1 }));

const schema = getSchema(documentExtensions());
const doc = schema.nodeFromJSON({ type: "doc", content: [
  { type: "paragraph", content: [{ type: "text", text: "before the picture" }] },
  { type: "image", attrs: { assetId: "a".repeat(64), alt: "" } },
  { type: "paragraph", content: [{ type: "text", text: "after the picture" }] },
] });
const PICTURE = 20;

function drawn() {
  const scroller = Object.assign(new EventTarget(), { scrollTop: 40, clientHeight: 400, getBoundingClientRect: () => ({ top: 0, height: 400 }) });
  const frames: (() => void)[] = [];
  vi.stubGlobal("requestAnimationFrame", (step: () => void) => frames.push(step));
  vi.stubGlobal("cancelAnimationFrame", (n: number) => { frames[n - 1] = () => {}; });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const editor = {
    state: EditorState.create({ doc }),
    isFocused: false,
    on: () => {}, off: () => {},
    getJSON: () => editor.state.doc.toJSON(),
    commands: { setTextSelection: ({ from, to }: { from: number; to: number }) => editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(doc, from, to))),
      setNodeSelection: (at: number) => editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(doc, at))) },
    view: {
      dom: { isConnected: true, contains: () => false, closest: (what: string) => (what === ".writer-scroll" ? scroller : null) },
      coordsAtPos: () => ({ top: 100 - scroller.scrollTop, bottom: 120 - scroller.scrollTop, left: 1, right: 2 }),
      dispatch: (tr: EditorState["tr"]) => { editor.state = editor.state.apply(tr); },
    },
  };
  return { editor: editor as unknown as Editor, scroller, next: () => frames.splice(0).forEach((step) => step()) };
}
afterEach(() => vi.unstubAllGlobals());

describe("a section's place (A3)", () => {
  it("does not write its last look over a place recorded after it", () => {
    const { editor, scroller, next } = drawn();
    const stop = trackPlace("P", "a", editor);
    next();
    scroller.scrollTop = 0;
    const fresh = recordPlace("P", "a", editor);
    stop();
    expect(placeMemory.get("P", "a")).toBe(fresh);
  });
  it("puts a selected picture back as a selected picture, and a selection made backwards from its own end", () => {
    const { editor } = drawn();
    for (const made of [NodeSelection.create(doc, PICTURE), TextSelection.create(doc, 9, 3)]) {
      editor.view.dispatch(editor.state.tr.setSelection(made));
      recordPlace("P", "b", editor);
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(doc, 1)));
      applyArrival(editor, { projectId: "P", entryId: "b", from: "open" }, { only: "caret" });
      expect(editor.state.selection.toJSON()).toEqual(made.toJSON());
    }
  });
});

it("a place asked for that is exactly a picture is the picture, selected as one (B4)", () => {
  const { editor } = drawn();
  applyArrival(editor, { projectId: "P", entryId: "d", from: "undo", select: { from: PICTURE, to: PICTURE + 1 } }, { only: "caret" });
  expect(editor.state.selection.toJSON()).toEqual(NodeSelection.create(doc, PICTURE).toJSON());
});

describe("an arrival asked for while the section is already drawn (A4)", () => {
  // The page as `flushArrival` sees it: what is open over the text, and what has the keyboard.
  const page = (open: string, at: "button" | "input") => vi.stubGlobal("document", {
    querySelector: (what: string) => (open && what.includes(open) ? {} : null),
    activeElement: { matches: (what: string) => what.includes(at) },
  });
  it("waits while a dialog or a popover is open or the writer types elsewhere, then is applied once", () => {
    const { editor } = drawn();
    const stop = trackPlace("P", "c", editor);
    requestArrival({ projectId: "P", entryId: "c", from: "open", select: { from: 9, to: 9 } });
    for (const [open, at] of [[".modal-backdrop", "button"], [".popover", "button"], ["", "input"]] as const) {
      page(open, at);
      flushArrival();
      expect(editor.state.selection.from, `${open || at}`).not.toBe(9);
    }
    page("", "button");
    flushArrival();
    expect(editor.state.selection.from).toBe(9);
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(doc, 1)));
    flushArrival();
    expect(editor.state.selection.from).toBe(1);
    stop();
  });
});
