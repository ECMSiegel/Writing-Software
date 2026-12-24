import { describe, expect, it, vi } from "vitest";
import type { MutableRefObject } from "react";
import { getSchema } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import { documentExtensions } from "../editor/extensions";
import { newProject, type Annotation, type Project } from "../model";
import { makeCommentJump, resolvePendingJump } from "./commentJump";
import { showPassage } from "./useSectionScroll";

vi.mock("./useSectionScroll", () => ({ showPassage: vi.fn() }));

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

describe("resolvePendingJump", () => {
  const schema = getSchema(documentExtensions());
  const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Tides matter here." }] }] };

  function jumpTo(comment: Annotation, shown: unknown = content) {
    const project = newProject("Jump");
    const open: Project = {
      ...project,
      entries: project.entries.map((e, i) => (i === 0 ? { ...e, content } : e)),
      annotations: [{ ...comment, entryId: project.entries[0].id }],
    };
    const entryId = project.entries[0].id;
    const mutate = vi.fn((_change: (p: Project) => Project, _edit?: unknown, _undo?: unknown) => null);
    const pendingJump = ref<Jump>({ id: comment.id, entryId });
    const editor = { schema, state: { doc: schema.nodeFromJSON(shown) }, commands: { focus: vi.fn() } } as unknown as Editor;
    vi.mocked(showPassage).mockClear();
    resolvePendingJump({ editor, entryId, current: ref<Project | null>(open), pendingJump, mutate, setNotice: vi.fn() });
    return { open, mutate, pendingJump };
  }

  it("gives an old comment its place, as a change that is no undo step, and shows the passage", () => {
    const s = jumpTo(annotation({ quote: "matter" }));
    expect(s.mutate).toHaveBeenCalledTimes(1);
    const [change, edit, undo] = s.mutate.mock.calls[0];
    expect(edit).toBeUndefined();
    expect(undo).toEqual({ undo: false });
    expect(change(s.open).annotations![0].anchor).toMatchObject({ from: 7, to: 13, status: "attached" });
    expect(showPassage).toHaveBeenCalledTimes(1);
    expect(s.pendingJump.current).toBeNull();
  });

  it("changes nothing for a comment that has its place already", () => {
    const anchor = { version: 1 as const, from: 7, to: 13, entryRevision: 0, prefix: "Tides ", suffix: " here.", status: "attached" as const };
    const s = jumpTo(annotation({ quote: "matter", anchor }));
    expect(s.mutate).not.toHaveBeenCalled();
    expect(showPassage).toHaveBeenCalledTimes(1);
  });

  it("saves nothing when the editor's words are not the saved ones", () => {
    const s = jumpTo(annotation({ quote: "matter" }), { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Now tides matter here." }] }] });
    expect(s.mutate).not.toHaveBeenCalled();
    expect(showPassage).not.toHaveBeenCalled();
  });

  it("shows the passage in an editor that has its empty last paragraph, not saved yet", () => {
    const anchor = { version: 1 as const, from: 7, to: 13, entryRevision: 0, prefix: "Tides ", suffix: " here.", status: "attached" as const };
    jumpTo(annotation({ quote: "matter", anchor }), { ...content, content: [...content.content, { type: "paragraph" }] });
    expect(showPassage).toHaveBeenCalledTimes(1);
  });
});
