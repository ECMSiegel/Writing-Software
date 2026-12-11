import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/react";
import { newProject, type Project } from "../model";
import type { AppContext } from "../actions/context";
import { canRedo, clearUndo, pushUndo, recordEditorTransaction, undoLast } from "./stack";
import { handleUndoRedoKey, type UndoKeyEnv } from "./undoKeys";

type Chord = "edit.undo" | "redo" | null;
const editorDom = { name: "editor" };
const row = { closest: () => null };
const textField = { closest: (s: string) => (s.includes("textarea") ? {} : null) };
const dialogButton = { closest: (s: string) => (s.includes("dialog") ? {} : null) };
const slider = { closest: (s: string) => (s.includes("slider") ? {} : null) };

function press(target: unknown, chord: Chord) {
  return { target, chord, preventDefault: vi.fn(), stopPropagation: vi.fn() };
}

// A project one change ahead of `before`, with the undo entry that goes between them.
function projectWithEntry() {
  const before = newProject("Before");
  const after: Project = { ...before, title: "After", revision: before.revision + 1 };
  pushUndo({ label: "Rename project", before, after: after.revision, at: 1000 });
  return { before, after };
}

function makeEnv(project: Project | null, opts: { editorCanUndo?: boolean } = {}) {
  const run = vi.fn((_id: "edit.undo" | "redo") => true);
  const undo = vi.fn();
  const editor = {
    view: { dom: { contains: (t: unknown) => t === editorDom } },
    can: () => ({ undo: () => !!opts.editorCanUndo }),
    commands: { undo },
  } as unknown as Editor;
  const env: UndoKeyEnv = {
    getProject: () => project,
    getEditor: () => editor,
    getActiveEntryId: () => "e1",
    chordOf: (event) => (event as unknown as { chord: Chord }).chord,
    run,
  };
  return { env, run, undo };
}

// Puts a real redo entry on the stack: the project one change ahead, then undone.
function projectWithRedo(): Project {
  const { before, after } = projectWithEntry();
  const ctx = {
    project: after,
    activeEntryId: null,
    editor: null,
    mutate: (change: (p: Project) => Project) => {
      ctx.project = { ...change(ctx.project), revision: ctx.project.revision + 1 };
    },
    notify: () => {},
  } as unknown as AppContext & { project: Project };
  expect(undoLast(ctx)).toBe(true);
  expect(ctx.project.title).toBe(before.title);
  expect(canRedo(ctx.project.id, ctx.project.revision)).toBe(true);
  return ctx.project;
}

beforeEach(() => clearUndo());

describe("Cmd+Z", () => {
  it("leaves a key that is not Undo or Redo alone", () => {
    const { after } = projectWithEntry();
    const { env, run } = makeEnv(after);
    const event = press(row, null);
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("is left to a text field outside the editor", () => {
    const { after } = projectWithEntry();
    const { env, run } = makeEnv(after);
    const event = press(textField, "edit.undo");
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("is taken from a sidebar row when the stack can undo", () => {
    const { after } = projectWithEntry();
    const { env, run } = makeEnv(after);
    const event = press(row, "edit.undo");
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(true);
    expect(run).toHaveBeenCalledWith("edit.undo");
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it("is taken from a sidebar row when only the editor can undo and its edit is newer", () => {
    const project = newProject("Only typing");
    recordEditorTransaction("e1", 5000);
    const { env, run } = makeEnv(project, { editorCanUndo: true });
    expect(handleUndoRedoKey(press(row, "edit.undo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(run).toHaveBeenCalledWith("edit.undo");
  });

  it("is left alone from a sidebar row when the editor's edit is older than the project change", () => {
    const { after } = projectWithEntry();
    recordEditorTransaction("e1", 10);
    const { env } = makeEnv({ ...after, revision: after.revision + 5 }, { editorCanUndo: true });
    // The entry is no longer current (the project moved on) and the typing is older than it: nothing to take.
    expect(handleUndoRedoKey(press(row, "edit.undo") as unknown as KeyboardEvent, env)).toBe(false);
  });

  it("is left to the editor's own history while the editor has focus and the stack cannot undo", () => {
    const { env, run } = makeEnv(newProject("Typing"), { editorCanUndo: true });
    recordEditorTransaction("e1", 5000);
    expect(handleUndoRedoKey(press(editorDom, "edit.undo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("is taken in the editor when the stack can undo", () => {
    const { after } = projectWithEntry();
    const { env, run } = makeEnv(after);
    expect(handleUndoRedoKey(press(editorDom, "edit.undo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(run).toHaveBeenCalledWith("edit.undo");
  });

  it("is never taken from behind a dialog or menu", () => {
    const { after } = projectWithEntry();
    const { env, run } = makeEnv(after, { editorCanUndo: true });
    recordEditorTransaction("e1", 5000);
    expect(handleUndoRedoKey(press(dialogButton, "edit.undo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("is taken from a slider when the stack can undo", () => {
    const { after } = projectWithEntry();
    const { env, run } = makeEnv(after);
    expect(handleUndoRedoKey(press(slider, "edit.undo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(run).toHaveBeenCalledWith("edit.undo");
  });
});

describe("Shift+Cmd+Z", () => {
  it("is taken from a sidebar row only when canRedo is true", () => {
    const project = projectWithRedo();
    const { env, run } = makeEnv(project);
    const event = press(row, "redo");
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(true);
    expect(run).toHaveBeenCalledWith("redo");
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it("is taken in the editor when canRedo is true", () => {
    const project = projectWithRedo();
    const { env, run } = makeEnv(project);
    expect(handleUndoRedoKey(press(editorDom, "redo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(run).toHaveBeenCalledWith("redo");
  });

  it("is left alone when canRedo is false", () => {
    const { after } = projectWithEntry();
    const { env, run } = makeEnv(after);
    const event = press(row, "redo");
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("is left alone when the project moved on since the undo", () => {
    const project = projectWithRedo();
    const { env, run } = makeEnv({ ...project, revision: project.revision + 1 });
    expect(handleUndoRedoKey(press(row, "redo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("is never taken from a text field outside the editor or from behind a dialog or menu", () => {
    const project = projectWithRedo();
    const { env, run } = makeEnv(project);
    expect(handleUndoRedoKey(press(textField, "redo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(handleUndoRedoKey(press(dialogButton, "redo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });
});
