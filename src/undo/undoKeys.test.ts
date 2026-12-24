import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAction } from "../actions/registry";
import * as find from "../editor/find";
import { newProject, type Project } from "../model";
import { pushUndo } from "./stack";
import { adoptTimeline, moveItem, pushMark, redoAvailable, setMarkPort, setUndoProject, timelineOf, type MarkPort } from "./timeline";
import { handleUndoRedoKey, type UndoKeyEnv } from "./undoKeys";

type Chord = "edit.undo" | "redo" | null;
const editorDom = { closest: (s: string) => (s.includes("contenteditable") || s.includes("writing-surface") ? editorDom : null), matches: (s: string) => s === ".writing-surface" };
const row = { closest: () => null };
const textField = { closest: (s: string) => (s.includes("textarea") ? textField : null), matches: () => false };
const dialogButton = { closest: (s: string) => (s.includes("dialog") ? {} : null) };
const slider = { closest: (s: string) => (s.includes("slider") ? {} : null) };

function press(target: unknown, chord: Chord) {
  return { target, chord, preventDefault: vi.fn(), stopPropagation: vi.fn() };
}

// A project one change ahead of `before`, with the undo entry that goes between them.
function projectWithEntry(at = 1000) {
  const before = newProject("Before");
  const after: Project = { ...before, title: "After", revision: before.revision + 1 };
  adoptTimeline(after);
  setUndoProject(after.id);
  pushUndo({ label: "Rename project", before, at, afterProject: after });
  return { before, after };
}

function makeEnv(project: Project | null) {
  const perform = vi.fn((_id: "edit.undo" | "redo") => {});
  const env: UndoKeyEnv = {
    getProject: () => project,
    getEditor: () => null,
    chordOf: (event) => (event as unknown as { chord: Chord }).chord,
    perform,
  };
  return { env, perform };
}
/** One typing step in a section on screen, or in one that is not. */
function typed(project: Project, onScreen: boolean) {
  adoptTimeline(project);
  setMarkPort({ onScreen: () => onScreen } as unknown as MarkPort);
  pushMark(project.id, { sectionId: "e1", editorId: "editor", at: 5000 });
}

// Puts a real redo entry on the stack: the project one change ahead, then undone.
function projectWithRedo(): Project {
  const { after } = projectWithEntry();
  moveItem(after.id, timelineOf(after.id).done[0], "undo");
  expect(redoAvailable(after.id)).toBe(true);
  return after;
}

beforeEach(() => setUndoProject(null));
afterEach(() => setMarkPort(null));

describe("Cmd+Z", () => {
  it("leaves a key that is not Undo or Redo alone", () => {
    const { after } = projectWithEntry();
    const { env, perform } = makeEnv(after);
    const event = press(row, null);
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(false);
    expect(perform).not.toHaveBeenCalled();
  });

  it("is left to a text field outside the editor", () => {
    const { after } = projectWithEntry();
    const { env, perform } = makeEnv(after);
    const event = press(textField, "edit.undo");
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(false);
    expect(perform).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("is taken from a sidebar row when the stack can undo", () => {
    const { after } = projectWithEntry();
    const { env, perform } = makeEnv(after);
    const event = press(row, "edit.undo");
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(true);
    expect(perform).toHaveBeenCalledWith("edit.undo");
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it.each([["a sidebar row", row], ["the editor", editorDom]])("is taken from %s when only typing on screen can be undone", (_where, target) => {
    const project = newProject("Only typing");
    typed(project, true);
    const { env, perform } = makeEnv(project);
    expect(handleUndoRedoKey(press(target, "edit.undo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(perform).toHaveBeenCalledWith("edit.undo");
  });

  it("is left alone while the only typing is in a section off the screen, and when there is nothing", () => {
    const project = newProject("Only typing");
    const { env, perform } = makeEnv(project);
    expect(handleUndoRedoKey(press(row, "edit.undo") as unknown as KeyboardEvent, env)).toBe(false);
    typed(project, false);
    expect(handleUndoRedoKey(press(row, "edit.undo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(perform).not.toHaveBeenCalled();
  });

  it("is taken in the editor when the list can undo", () => {
    const { after } = projectWithEntry();
    const { env, perform } = makeEnv(after);
    expect(handleUndoRedoKey(press(editorDom, "edit.undo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(perform).toHaveBeenCalledWith("edit.undo");
  });

  it("in the find bar is the box's own, right after Replace all too, and the project's from one of its buttons", () => {
    const { after } = projectWithEntry();
    const { env, perform } = makeEnv(after);
    const bar = (inner: { closest: (s: string) => unknown }) => ({ ...inner, closest: (s: string) => (s === ".find-bar" ? {} : inner.closest(s)) });
    const pending = vi.spyOn(find, "replaceAllPending").mockReturnValue(true);
    expect(handleUndoRedoKey(press(bar(textField), "edit.undo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(perform).not.toHaveBeenCalled();
    expect(handleUndoRedoKey(press(bar(row), "edit.undo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(perform).toHaveBeenCalledTimes(1);
    pending.mockRestore();
  });

  it("is never taken from behind a dialog or menu", () => {
    const { after } = projectWithEntry();
    const { env, perform } = makeEnv(after);
    expect(handleUndoRedoKey(press(dialogButton, "edit.undo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(perform).not.toHaveBeenCalled();
  });

  it("is taken from a slider when the stack can undo", () => {
    const { after } = projectWithEntry();
    const { env, perform } = makeEnv(after);
    expect(handleUndoRedoKey(press(slider, "edit.undo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(perform).toHaveBeenCalledWith("edit.undo");
  });
});

describe("Shift+Cmd+Z", () => {
  it("is taken from a sidebar row only when redoAvailable is true", () => {
    const project = projectWithRedo();
    const { env, perform } = makeEnv(project);
    const event = press(row, "redo");
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(true);
    expect(perform).toHaveBeenCalledWith("redo");
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it("is taken in the editor when redoAvailable is true", () => {
    const project = projectWithRedo();
    const { env, perform } = makeEnv(project);
    expect(handleUndoRedoKey(press(editorDom, "redo") as unknown as KeyboardEvent, env)).toBe(true);
    expect(perform).toHaveBeenCalledWith("redo");
  });

  it("is left alone when redoAvailable is false", () => {
    const { after } = projectWithEntry();
    const { env, perform } = makeEnv(after);
    const event = press(row, "redo");
    expect(handleUndoRedoKey(event as unknown as KeyboardEvent, env)).toBe(false);
    expect(perform).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("is never taken from a text field outside the editor or from behind a dialog or menu", () => {
    const project = projectWithRedo();
    const { env, perform } = makeEnv(project);
    expect(handleUndoRedoKey(press(textField, "redo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(handleUndoRedoKey(press(dialogButton, "redo") as unknown as KeyboardEvent, env)).toBe(false);
    expect(perform).not.toHaveBeenCalled();
  });
});

describe("the actions", () => {
  it("Undo and Redo ask the list and never the editor, whose own undo would leave the project behind", () => {
    const project = projectWithRedo();
    const [performUndo, performRedo, own] = [vi.fn(), vi.fn(), vi.fn()];
    const ctx = { project, editor: { can: own, chain: own, commands: { undo: own, redo: own } }, performUndo, performRedo } as never;
    runAction("redo", ctx);
    expect(performRedo).toHaveBeenCalledWith("palette");
    moveItem(project.id, timelineOf(project.id).undone[0], "redo");
    runAction("edit.undo", ctx);
    expect(performUndo).toHaveBeenCalledWith("palette");
    expect(own).not.toHaveBeenCalled();
  });
});
