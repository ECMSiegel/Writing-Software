import { describe, expect, it, vi } from "vitest";
import type { MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Annotation } from "../model";
import { makeCommentJump } from "./commentJump";

type Jump = { id: string; entryId: string } | null;

function ref<T>(value: T): MutableRefObject<T> {
  return { current: value };
}

function annotation(over: Partial<Annotation> = {}): Annotation {
  return { id: "c1", entryId: "e1", quote: "a passage", ...over } as Annotation;
}

function setup(opened: boolean | ((entryId: string, caret: string, after?: (e: Editor) => void) => boolean)) {
  const pendingJump = ref<Jump>(null);
  const pendingFootnote = ref<Jump>({ id: "f1", entryId: "e9" });
  const visitSection = vi.fn(typeof opened === "function" ? opened : () => opened);
  const editorReady = vi.fn();
  const setMode = vi.fn();
  const setDestination = vi.fn();
  const setNotice = vi.fn();
  const jump = makeCommentJump({
    pendingJump,
    pendingFootnote,
    visitSection,
    editorReady,
    setMode,
    setDestination,
    setNotice,
  });
  return { jump, pendingJump, pendingFootnote, visitSection, editorReady, setMode, setDestination, setNotice };
}

describe("makeCommentJump", () => {
  it("gives a comment with a quote the notice 'Opened commented passage.'", () => {
    const s = setup(true);
    s.jump(annotation());
    expect(s.setNotice).toHaveBeenCalledWith("Opened commented passage.");
  });

  it("gives a comment with no quote the notice 'Opened section.'", () => {
    const s = setup(true);
    s.jump(annotation({ quote: undefined }));
    expect(s.setNotice).toHaveBeenCalledWith("Opened section.");
  });

  it("sets pendingJump to the comment's id and entry when the section is not open yet", () => {
    const s = setup(false);
    s.jump(annotation());
    expect(s.pendingJump.current).toEqual({ id: "c1", entryId: "e1" });
    expect(s.visitSection).toHaveBeenCalledWith("e1", "keep", expect.any(Function));
  });

  it("hands the open editor to editorReady with the pending jump set", () => {
    const editor = { id: "editor" } as unknown as Editor;
    const s = setup((_entryId, _caret, after) => {
      after?.(editor);
      return true;
    });
    s.jump(annotation());
    expect(s.pendingJump.current).toEqual({ id: "c1", entryId: "e1" });
    expect(s.editorReady).toHaveBeenCalledWith(editor, "e1");
  });

  it("switches to the writing mode and the manuscript", () => {
    const s = setup(true);
    s.jump(annotation());
    expect(s.setMode).toHaveBeenCalledWith("write");
    expect(s.setDestination).toHaveBeenCalledWith("manuscript");
  });

  it("clears an open footnote request", () => {
    const s = setup(true);
    s.jump(annotation());
    expect(s.pendingFootnote.current).toBeNull();
  });
});
