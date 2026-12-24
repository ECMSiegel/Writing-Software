import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import { createCommentAnchor } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { newProject, type Annotation, type Project } from "../model";
import { SaveQueue, type Journal } from "../save-queue";
import { typedCommentInStoredProject } from "../comments/typedCommentInStoredProject";
import { beginDraft, clearForProject, endDraft, getCommentView, setDraftText, setEdit, typedCommentIn } from "../comments/commentViewStore";
import { makeQuit } from "./quit";
import { storage } from "../storage";
import { home } from "../storeHomes/home";
import { editsHeld, noteRefusedEdit, registerSaveSource, setGateDomForTesting, STILL_TYPING } from "./saveGate";

// The order of a quit, with the real save queue and the real hold. The Mac's part (backup, finish_quit) is faked.

/** A step that waits until the test ends it. */
function step() {
  const calls: { done: () => void; fail: (e: unknown) => void }[] = [];
  return { calls, run: () => new Promise<void>((done, fail) => void calls.push({ done, fail })) };
}
const pass = () => vi.advanceTimersByTimeAsync(100);
/** No room for a recovery journal: what the disk refuses is then nowhere else. */
const noJournal: Journal = {
  getItem: () => null, removeItem: () => {},
  setItem: () => { throw new Error("full"); },
};

function app() {
  let project: Project = newProject("Quit");
  const commentCheck = { run: async (): Promise<string | undefined> => undefined };
  const seen = { stored: "", error: "", busy: false, inert: false, refused: 0 };
  const disk = { full: false };
  const heard: Record<string, (target: { isConnected: boolean } | null) => void> = {};
  let onBlur = () => {};
  setGateDomForTesting({
    root: () => ({ setAttribute: () => void (seen.inert = true), removeAttribute: () => void (seen.inert = false) }),
    active: () => ({ isConnected: true, focus: () => {}, blur: () => onBlur(), matches: () => false }),
    selection: () => () => {},
    listen: (type, fn) => {
      heard[type] = fn as (typeof heard)[string];
      return () => {};
    },
  });
  const queue = new SaveQueue(async ({ header }) => {
    if (disk.full) throw new Error("disk is full");
    seen.stored = header.title;
  }, noJournal, () => {});
  queue.open(project.id, project);
  registerSaveSource({ queue, open: () => [], refused: (n) => void (seen.refused += n) });
  /** An edit as useProjectMutation makes it. */
  const type = (title: string) => {
    if (editsHeld()) return noteRefusedEdit();
    project = { ...project, title, revision: project.revision + 1 };
    queue.enqueue(project);
  };
  const [backup, finish] = [step(), step()];
  const quit = makeQuit({
    save: () => queue.flush(), backup: backup.run, finish: finish.run,
    setBusy: (busy) => void (seen.busy = busy), setError: (text) => void (seen.error = text),
    typedComment: () => commentCheck.run(),
  });
  return { seen, disk, type, backup, finish, quit, title: () => project.title,
    project: () => project, setTypedComment: (run: typeof commentCheck.run) => void (commentCheck.run = run),
    rename: (title: string) => void (onBlur = () => type(title)),
    composing: () => heard.compositionstart({ isConnected: true }), composed: () => heard.compositionend(null) };
}
let a: ReturnType<typeof app>;
beforeEach(() => {
  vi.useFakeTimers();
  a = app();
});
afterEach(() => {
  setGateDomForTesting(null);
  vi.useRealTimers();
});
/** Open again, with nothing in the way of the writer. */
const live = { busy: false, inert: false };
const commentDoc = getSchema(documentExtensions()).nodeFromJSON({
  type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Kept." }] }],
});
function clearComments(projectId: string) {
  endDraft();
  for (const id of Object.keys(getCommentView().edits)) setEdit(id, undefined);
  clearForProject(projectId);
  endDraft();
  for (const id of Object.keys(getCommentView().edits)) setEdit(id, undefined);
}
function leaveDraft(project: Project) {
  beginDraft({
    projectId: project.id,
    entryId: project.entries[0].id,
    quote: "Kept.",
    anchor: createCommentAnchor(commentDoc, 1, 6, 0)!,
  });
  setDraftText("half a comment");
}

describe("quitting", () => {
  it("keeps what was typed before it, and takes nothing more from then until the app is gone", async () => {
    a.type("before");
    void a.quit();
    await pass();
    expect(a.backup.calls).toHaveLength(1);
    a.disk.full = true;
    a.type("during the backup");
    await pass();
    a.backup.calls[0].done();
    await pass();
    a.type("during the Mac's part");
    await pass();
    a.finish.calls[0].done();
    await pass();
    // The page can still be there for a moment after the Mac said yes.
    a.type("after it");
    expect([a.title(), a.seen.stored]).toEqual(["before", "before"]);
    expect(a.seen).toMatchObject({ busy: true, inert: true });
  });

  it("a letter on its way into the document, and a name still in its field, are in the save", async () => {
    a.rename("Named");
    setTimeout(() => a.type("landed"), 20);
    void a.quit();
    await vi.advanceTimersByTimeAsync(25);
    expect([a.title(), a.seen.inert]).toEqual(["landed", false]);
    await pass();
    expect([a.seen.stored, a.seen.inert]).toEqual(["Named", true]);
  });

  it("a save that fails: no backup, no exit, the reason is said and the page is the writer's again", async () => {
    a.disk.full = true;
    a.type("words");
    void a.quit("Close stopped. ");
    a.type("late words");
    await pass();
    expect(a.seen).toMatchObject({ ...live, error: "Close stopped. disk is full" });
    expect([a.backup.calls.length, a.finish.calls.length]).toEqual([0, 0]);
    a.disk.full = false;
    a.type("more words");
    void a.quit();
    await pass();
    expect([a.seen.stored, a.seen.error, a.backup.calls.length]).toEqual(["more words", "", 1]);
  });

  it("a typed comment stops the quit with its own sentence and gives the page back", async () => {
    const project = a.project();
    clearComments(project.id);
    leaveDraft(project);
    a.setTypedComment(() => typedCommentIn(async (id) => id === project.id ? project : null));
    void a.quit("Close stopped because saving failed. ");
    await pass();
    expect(a.seen).toMatchObject({ ...live,
      error: "A comment typed in “Quit” is not saved yet. Turn on Comments in that project, save or cancel the comment, then quit again.",
    });
    expect([a.backup.calls.length, a.finish.calls.length]).toEqual([0, 0]);
  });

  it("a typed comment of a project listed as damaged stops the quit; once that project is set aside it does not", async () => {
    const project = a.project();
    clearComments(project.id);
    leaveDraft(project);
    const list = vi.spyOn(storage, "list").mockResolvedValue({ projects: [], damaged: [project.id] });
    const read = vi.spyOn(home(), "loadRaw").mockRejectedValue(new Error("disk I/O error"));
    a.setTypedComment(typedCommentInStoredProject);
    void a.quit("Close stopped because saving failed. ");
    await pass();
    expect(a.seen).toMatchObject({ ...live, error: "Could not check for an unsaved comment. disk I/O error" });
    expect([a.backup.calls.length, a.finish.calls.length]).toEqual([0, 0]);
    // Only the listing failed to read it: what is typed is known, and named.
    read.mockResolvedValue(project);
    void a.quit();
    await pass();
    expect(a.seen).toMatchObject({ ...live, error: expect.stringContaining("A comment typed in “Quit” is not saved yet.") });
    list.mockResolvedValue({ projects: [], damaged: [] });
    void a.quit();
    await pass();
    expect([a.seen.error, a.backup.calls.length]).toEqual(["", 1]);
    list.mockRestore();
    read.mockRestore();
  });

  it("a typed comment of a deleted project does not stop the quit", async () => {
    const project = a.project();
    clearComments(project.id);
    leaveDraft(project);
    a.setTypedComment(() => typedCommentIn(async () => null));
    void a.quit();
    await pass();
    expect([a.seen.error, a.backup.calls.length]).toEqual(["", 1]);
    a.backup.calls[0].done();
    await pass();
    a.finish.calls[0].done();
    await pass();
  });

  it("an edit put back as it was does not stop the quit", async () => {
    const project = a.project();
    const annotation: Annotation = {
      id: "comment", entryId: project.entries[0].id, quote: "Kept.", text: "already saved", resolved: false,
      createdAt: "2026-01-01T00:00:00.000Z", kind: "comment",
    };
    const stored = { ...project, annotations: [annotation] };
    clearComments(project.id);
    setEdit(annotation.id, annotation.text);
    a.setTypedComment(() => typedCommentIn(async (id) => id === project.id ? stored : null));
    void a.quit();
    await pass();
    expect([a.seen.error, a.backup.calls.length]).toEqual(["", 1]);
    a.backup.calls[0].done();
    await pass();
    a.finish.calls[0].done();
    await pass();
  });

  it("a failed comment check gives the page back with an error, so a later quit can work", async () => {
    a.setTypedComment(async () => { throw new Error("comment read failed"); });
    void a.quit("Close stopped because saving failed. ");
    await pass();
    expect(a.seen).toMatchObject({ ...live, error: "Could not check for an unsaved comment. comment read failed" });
    expect(a.backup.calls).toHaveLength(0);
    a.setTypedComment(async () => undefined);
    void a.quit();
    await pass();
    expect(a.backup.calls).toHaveLength(1);
  });

  it("a name still in its field that cannot be saved stops the quit too", async () => {
    a.disk.full = true;
    a.rename("Named");
    void a.quit();
    await pass();
    expect(a.seen).toMatchObject({ ...live, error: "disk is full" });
    expect(a.backup.calls).toHaveLength(0);
  });

  it.each(["backup", "finish"] as const)("a %s that throws: the page is the writer's again, and is told what was refused", async (which) => {
    void a.quit();
    await pass();
    a.type("refused");
    if (which === "finish") {
      a.backup.calls[0].done();
      await pass();
    }
    a[which].calls[0].fail("The copy failed.");
    await pass();
    expect(a.seen).toMatchObject({ ...live, error: "The copy failed.", refused: 1 });
    a.type("typed on");
    await vi.advanceTimersByTimeAsync(500);
    expect(a.seen.stored).toBe("typed on");
  });

  it("a second quit while the first runs starts nothing, and none does once the Mac said yes", async () => {
    void a.quit();
    void a.quit("Close stopped. ");
    await pass();
    void a.quit();
    await pass();
    expect(a.backup.calls).toHaveLength(1);
    a.backup.calls[0].done();
    await pass();
    void a.quit();
    a.finish.calls[0].done();
    await pass();
    void a.quit();
    await pass();
    expect([a.backup.calls.length, a.finish.calls.length]).toEqual([1, 1]);
  });

  it("a letter that is still being composed stops it, with nothing held; once it has landed a quit goes on", async () => {
    a.composing();
    void a.quit("Close stopped. ");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(a.seen).toMatchObject({ ...live, error: STILL_TYPING });
    expect(a.backup.calls).toHaveLength(0);
    void a.quit();
    await vi.advanceTimersByTimeAsync(500);
    a.type("é");
    a.composed();
    await pass();
    expect([a.seen.stored, a.seen.error, a.backup.calls.length]).toEqual(["é", "", 1]);
  });
});
