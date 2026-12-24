import { afterEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { JSONContent } from "@tiptap/react";
import { entry, newProject, type Project } from "../model";
import { defaultPageLayout, type PageLayout } from "../editor/formatting";
import { editorSettings } from "../research/documentSettingsDefaults";
import { closeHistory, undoDepth } from "@tiptap/pm/history";
import { createSectionEditor, type SectionPorts } from "../editor/useSectionEditor";
import { documentExtensions } from "../editor/extensions";
import { heldRepair, holdOnMount } from "../editor/mountRepair";
import { passRiders, rideWith } from "../editor/projectRider";
import { makeWriterHandlers, type WriterBridge, type WriterWho } from "./writerBridge";
import { applyPatch } from "../undo/patch";
import { pushUndo } from "../undo/stack";
import { timelineOf, type Step } from "../undo/timeline";
import { bindSection, claimSlot, createMounts, type MountToken } from "./mountRegistry";

// The five editor-to-project writers pinned as they are today (card W0-9a): this file describes the
// code that was moved out of App.tsx, not what the code ought to do.

type Amendment = NonNullable<WriterBridge["pendingContentChange"]["current"]>;
type MutateCall = {
  change: (p: Project) => Project;
  edit?: { entryId: string; transaction: Transaction };
  undo?: { label?: string; undo?: boolean; restore?: boolean };
};

const transaction = { docChanged: true, time: 5 } as unknown as Transaction;

function fixture(options: { epoch?: number; openProject?: Project | null } = {}) {
  const project: Project = {
    ...newProject("Bridge"),
    research: {
      sources: [],
      notes: [],
      footnotes: [
        { id: "empty", text: "" },
        { id: "typed", text: "kept" },
        { id: "cited", text: "", sourceId: "s1" },
      ],
    },
  };
  const second = entry("section", "Second");
  project.entries = [...project.entries, second];
  project.order = [...project.order, second.id];
  const calls: MutateCall[] = [];
  const notices: string[] = [];
  const bridge: WriterBridge = {
    current: { current: options.openProject === undefined ? project : options.openProject },
    editorEpochRef: { current: options.epoch ?? 0 },
    pendingContentChange: { current: null },
    pointerInput: { current: false },
    mutate: (change, edit, undo) => { calls.push({ change, edit, undo }); return null; },
    notifyUndo: (text) => { notices.push(text); },
  };
  const who = { mountEpoch: 0, projectId: project.id, entryId: project.entries[0].id };
  return { project, second, bridge, calls, notices, who };
}

const handlersFor = (f: ReturnType<typeof fixture>, who: WriterWho = f.who) => makeWriterHandlers(f.bridge, who);
const edit = (h: ReturnType<typeof handlersFor>) => h.onEdit({ type: "doc", content: [] } as JSONContent, "words", transaction);
const calls = {
  textChange: (h: ReturnType<typeof handlersFor>) => h.onFootnoteTextChange("typed", "new"),
  delete: (h: ReturnType<typeof handlersFor>) => h.onFootnoteDelete("empty"),
  settings: (h: ReturnType<typeof handlersFor>) => h.onDocumentSettingsChange({ pageNumbers: "bottom" } as never),
  layout: (h: ReturnType<typeof handlersFor>) => h.onLayoutChange({ ...defaultPageLayout, zoom: 120 }),
  edit,
};
const all = Object.entries(calls);

afterEach(() => vi.useRealTimers());

describe("guards on every handler", () => {
  it.each(all)("%s does nothing when the editor's mount epoch is not the live one", (_name, run) => {
    const f = fixture({ epoch: 3 });
    f.bridge.pendingContentChange.current = { projectId: f.project.id, entryId: f.who.entryId, amend: (p) => p };
    const channel = f.bridge.pendingContentChange.current;
    run(handlersFor(f, { ...f.who, mountEpoch: 2 }));
    expect(f.calls).toHaveLength(0);
    expect(f.notices).toHaveLength(0);
    expect(f.bridge.pendingContentChange.current).toBe(channel);
  });

  it.each(all)("%s does nothing when the open project is not the editor's project", (_name, run) => {
    const f = fixture({ openProject: { ...newProject("Other") } });
    const channel = (f.bridge.pendingContentChange.current = { projectId: f.project.id, entryId: f.who.entryId, amend: (p) => p } as Amendment);
    run(handlersFor(f));
    expect(f.calls).toHaveLength(0);
    expect(f.notices).toHaveLength(0);
    expect(f.bridge.pendingContentChange.current).toBe(channel);
  });

  it.each(all)("%s does nothing when no project is open", (_name, run) => {
    const f = fixture({ openProject: null });
    run(handlersFor(f));
    expect(f.calls).toHaveLength(0);
  });

  it.each(all)("%s checks the epoch before it reads the open project", (_name, run) => {
    const f = fixture({ epoch: 4 });
    const read = vi.fn(() => { throw new Error("current was read before the epoch check"); });
    Object.defineProperty(f.bridge.current, "current", { get: read });
    expect(() => run(handlersFor(f, { ...f.who, mountEpoch: 1 }))).not.toThrow();
    expect(read).not.toHaveBeenCalled();
  });

  it.each(all)("%s acts when the epoch and the project both match", (name, run) => {
    const f = fixture({ epoch: 2 });
    run(handlersFor(f, { ...f.who, mountEpoch: 2 }));
    if (name === "delete") {
      expect(f.calls).toHaveLength(0); // the delete handler only sets the amendment
      expect(f.bridge.pendingContentChange.current).not.toBeNull();
    } else {
      expect(f.calls).toHaveLength(1);
    }
  });
});

describe("onEdit", () => {
  it("writes the new content, text and updatedAt to its own entry only", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2031-04-05T06:07:08.000Z"));
    const f = fixture();
    const content = { type: "doc", content: [{ type: "paragraph" }] } as JSONContent;
    handlersFor(f).onEdit(content, "typed words", transaction);
    expect(f.calls).toHaveLength(1);
    const next = f.calls[0].change(f.project);
    expect(next.entries[0]).toEqual({ ...f.project.entries[0], content, text: "typed words", updatedAt: "2031-04-05T06:07:08.000Z" });
    expect(next.entries[1]).toBe(f.project.entries[1]);
    expect(next.id).toBe(f.project.id);
    expect(f.calls[0].edit).toEqual({ entryId: f.who.entryId, transaction });
    expect(f.calls[0].edit?.transaction).toBe(transaction);
    expect(f.calls[0].undo).toEqual({ undo: false });
    expect(f.notices).toEqual([]);
  });

  it("takes the amendment from the channel and clears the channel before it calls mutate", () => {
    const f = fixture();
    const amend = vi.fn((p: Project): Project => ({ ...p, title: "amended" }));
    f.bridge.pendingContentChange.current = { projectId: f.project.id, entryId: f.who.entryId, amend };
    let channelAtMutate: unknown = "unset";
    f.bridge.mutate = (change, edit, undo) => {
      channelAtMutate = f.bridge.pendingContentChange.current;
      f.calls.push({ change, edit, undo });
      return null;
    };
    handlersFor(f).onEdit({ type: "doc" }, "t", transaction);
    expect(channelAtMutate).toBeNull();
    expect(f.bridge.pendingContentChange.current).toBeNull();
    expect(amend).not.toHaveBeenCalled(); // applied inside the change, not before
    const next = f.calls[0].change(f.project);
    expect(amend).toHaveBeenCalledTimes(1);
    expect(next.title).toBe("amended");
    expect(next.entries[0].text).toBe("t"); // the amendment sees the edited project
    expect(amend.mock.calls[0][0].entries[0].text).toBe("t");
  });

  it("applies the amendment only when its project and entry match", () => {
    for (const mismatch of [
      { projectId: "another-project", entryId: "" },
      { projectId: "", entryId: "another-entry" },
    ]) {
      const f = fixture();
      const amend = vi.fn((p: Project): Project => ({ ...p, title: "amended" }));
      f.bridge.pendingContentChange.current = {
        projectId: mismatch.projectId || f.project.id,
        entryId: mismatch.entryId || f.who.entryId,
        amend,
        undoLabel: "Delete footnote",
      };
      handlersFor(f).onEdit({ type: "doc" }, "t", transaction);
      const next = f.calls[0].change(f.project);
      expect(amend).not.toHaveBeenCalled();
      expect(next.title).toBe(f.project.title);
      expect(next.entries[0].text).toBe("t"); // the entry is still changed
      // the undo label and the notice follow the amendment's label, not its match
      expect(f.calls[0].undo).toEqual({ label: "Delete footnote", undo: true, discrete: true });
      expect(f.notices).toEqual(["Deleted footnote"]);
    }
  });

  it("passes { label, undo: true, discrete: true } and notifies only when the amendment has an undoLabel", () => {
    const withLabel = fixture();
    withLabel.bridge.pendingContentChange.current = { projectId: withLabel.project.id, entryId: withLabel.who.entryId, amend: (p) => p, undoLabel: "Delete footnote" };
    handlersFor(withLabel).onEdit({ type: "doc" }, "t", transaction);
    expect(withLabel.calls[0].undo).toEqual({ label: "Delete footnote", undo: true, discrete: true });
    expect(withLabel.notices).toEqual(["Deleted footnote"]);

    const without = fixture();
    without.bridge.pendingContentChange.current = { projectId: without.project.id, entryId: without.who.entryId, amend: (p) => p };
    handlersFor(without).onEdit({ type: "doc" }, "t", transaction);
    expect(without.calls[0].undo).toEqual({ undo: false });
    expect(without.notices).toEqual([]);
  });

  it("calls mutate before notifyUndo", () => {
    const f = fixture();
    const order: string[] = [];
    f.bridge.mutate = () => { order.push("mutate"); return null; };
    f.bridge.notifyUndo = () => { order.push("notify"); };
    f.bridge.pendingContentChange.current = { projectId: f.project.id, entryId: f.who.entryId, amend: (p) => p, undoLabel: "Delete footnote" };
    handlersFor(f).onEdit({ type: "doc" }, "t", transaction);
    expect(order).toEqual(["mutate", "notify"]);
  });
});

describe("onEdit with riders (B3)", () => {
  const retitle = (word: string) => ({ label: `Add ${word}`, amend: (p: Project) => ({ ...p, title: `${p.title} ${word}` }) });
  const ridden = () => {
    const tr = EditorState.create({ schema: getSchema(documentExtensions()) }).tr.insertText("a", 1);
    rideWith(tr, retitle("one"));
    rideWith(tr, retitle("two"));
    passRiders(tr, [], tr);
    return tr;
  };

  it("writes the text and both riders in one change, one step of undo under the first one's label", () => {
    const f = fixture();
    handlersFor(f).onEdit({ type: "doc" }, "t", ridden());
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].undo).toEqual({ label: "Add one", undo: true, discrete: true });
    const next = f.calls[0].change(f.project);
    expect([next.title, next.entries[0].text]).toEqual(["Bridge one two", "t"]);
  });

  it("applies none for an editor that is no longer live", () => {
    const f = fixture({ epoch: 2 });
    handlersFor(f).onEdit({ type: "doc" }, "t", ridden());
    expect(f.calls).toHaveLength(0);
  });
});

describe("onFootnoteDelete", () => {
  it("sets the amendment on the channel without calling mutate", () => {
    const f = fixture();
    handlersFor(f).onFootnoteDelete("empty");
    const channel = f.bridge.pendingContentChange.current!;
    expect(f.calls).toHaveLength(0);
    expect(channel.undoLabel).toBe("Delete footnote");
    expect(channel.projectId).toBe(f.project.id);
    expect(channel.entryId).toBe(f.who.entryId);
  });

  it("removes only the empty, source-less footnote with that id", () => {
    const f = fixture();
    const h = handlersFor(f);
    h.onFootnoteDelete("empty");
    const after = f.bridge.pendingContentChange.current!.amend(f.project);
    expect(after.research!.footnotes.map((n) => n.id)).toEqual(["typed", "cited"]);
    // a typed note, a cited note and an id that is not there all stay
    h.onFootnoteDelete("typed");
    expect(f.bridge.pendingContentChange.current!.amend(f.project).research!.footnotes).toHaveLength(3);
    h.onFootnoteDelete("cited");
    expect(f.bridge.pendingContentChange.current!.amend(f.project).research!.footnotes).toHaveLength(3);
    h.onFootnoteDelete("nope");
    expect(f.bridge.pendingContentChange.current!.amend(f.project).research!.footnotes).toHaveLength(3);
  });

  it("leaves a project with no research as it is", () => {
    const f = fixture();
    handlersFor(f).onFootnoteDelete("empty");
    const bare = { ...f.project, research: undefined };
    expect(f.bridge.pendingContentChange.current!.amend(bare).research).toBeUndefined();
  });

  it("drops the amendment in a microtask when nothing consumed it", async () => {
    const f = fixture();
    handlersFor(f).onFootnoteDelete("empty");
    expect(f.bridge.pendingContentChange.current).not.toBeNull();
    await Promise.resolve();
    expect(f.bridge.pendingContentChange.current).toBeNull();
  });

  it("leaves the channel alone in the microtask when it holds a different amendment by then", async () => {
    const f = fixture();
    handlersFor(f).onFootnoteDelete("empty");
    const later: Amendment = { projectId: f.project.id, entryId: f.who.entryId, amend: (p) => p };
    f.bridge.pendingContentChange.current = later;
    await Promise.resolve();
    expect(f.bridge.pendingContentChange.current).toBe(later);
  });

  it("leaves a null channel null in the microtask (onEdit already consumed it)", async () => {
    const f = fixture();
    const h = handlersFor(f);
    h.onFootnoteDelete("empty");
    h.onEdit({ type: "doc" }, "t", transaction); // the Writer's content change right after
    expect(f.bridge.pendingContentChange.current).toBeNull();
    await Promise.resolve();
    expect(f.bridge.pendingContentChange.current).toBeNull();
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].undo).toEqual({ label: "Delete footnote", undo: true, discrete: true });
    // the record leaves in the same revision as the content change
    expect(f.calls[0].change(f.project).research!.footnotes.map((n) => n.id)).toEqual(["typed", "cited"]);
    expect(f.notices).toEqual(["Deleted footnote"]);
  });
});

describe("onFootnoteTextChange", () => {
  it("replaces only that footnote's text and calls mutate with no edit, as one step for each visit to the note", () => {
    const f = fixture();
    handlersFor(f).onFootnoteTextChange("typed", "rewritten");
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].edit).toBeUndefined();
    expect(f.calls[0].undo).toEqual({ label: "Edit note", undo: true, group: "footnote:typed" });
    const next = f.calls[0].change(f.project);
    expect(next.research!.footnotes).toEqual([
      { id: "empty", text: "" },
      { id: "typed", text: "rewritten" },
      { id: "cited", text: "", sourceId: "s1" },
    ]);
    expect(next.research!.sources).toBe(f.project.research!.sources);
    expect(next.entries).toBe(f.project.entries);
  });

  it("leaves a project with no research without research", () => {
    const f = fixture();
    handlersFor(f).onFootnoteTextChange("typed", "x");
    expect(f.calls[0].change({ ...f.project, research: undefined }).research).toBeUndefined();
  });
});

describe("onDocumentSettingsChange", () => {
  it("labels a header text change 'Page header text' and merges the patch with undo on", () => {
    const f = fixture();
    handlersFor(f).onDocumentSettingsChange({ pageHeaderText: "Chapter" } as never);
    expect(f.calls[0].undo).toEqual({ label: "Page header text", undo: true, discrete: false });
    expect(f.calls[0].edit).toBeUndefined();
    const base = { ...f.project, documentSettings: { fontSize: 12 } as never };
    expect(f.calls[0].change(base).documentSettings).toEqual({ fontSize: 12, pageHeaderText: "Chapter" });
  });

  it("names any other row in plain words, each change its own step", () => {
    const f = fixture();
    for (const patch of [{ pageNumbers: false }, { pageNumberPosition: "top-center" }, { pageFirstDifferent: true }, { marginInches: 1 }])
      handlersFor(f).onDocumentSettingsChange(patch as never);
    expect(f.calls.map((c) => c.undo)).toEqual(["Page numbers", "Page number position", "Different first page", "Page setup"]
      .map((label) => ({ label, undo: true, discrete: true })));
  });

  it("keeps the other settings and the rest of the project", () => {
    const f = fixture();
    handlersFor(f).onDocumentSettingsChange({ pageNumbers: "top" } as never);
    const next = f.calls[0].change({ ...f.project, documentSettings: undefined });
    expect(next.documentSettings).toEqual({ pageNumbers: "top" });
    expect(next.entries).toBe(f.project.entries);
  });
});

describe("onLayoutChange", () => {
  const marginPx = editorSettings(undefined).marginInches * 96;
  const base = { ...defaultPageLayout, margin: marginPx } as PageLayout;

  it("names a margin drag 'Margins', folding by the sides dragged", () => {
    const f = fixture();
    f.bridge.pointerInput.current = true;
    handlersFor(f).onLayoutChange({ ...base, margin: marginPx + 24 });
    expect(f.calls[0].undo).toEqual({ label: "Margins", undo: true, discrete: false, group: "ruler drag: margin" });
  });

  it("names a margin change from the keyboard 'Margins', each its own step", () => {
    const f = fixture();
    f.bridge.pointerInput.current = false;
    handlersFor(f).onLayoutChange({ ...base, margins: { top: 1, right: 2, bottom: 3, left: 4 } });
    expect(f.calls[0].undo).toEqual({ label: "Margins", undo: true, discrete: true });
  });

  it("joins margin and margins with ' + ' and names a ruler label even when other keys changed too", () => {
    const f = fixture();
    f.bridge.pointerInput.current = true;
    handlersFor(f).onLayoutChange({ ...base, margin: marginPx + 24, margins: { top: 1, right: 1, bottom: 1, left: 1 }, zoom: 150 });
    expect(f.calls[0].undo).toEqual({ label: "Margins", undo: true, discrete: false, group: "ruler drag: margin + margins" });
  });

  it("names the other page choices in plain words, each change its own step", () => {
    const f = fixture();
    for (const change of [{ paper: "a4" }, { lineLength: 80 }, { marginsLinked: false }, { topGap: 40 }])
      handlersFor(f).onLayoutChange({ ...base, ...change } as PageLayout);
    expect(f.calls.map((c) => c.undo)).toEqual(["Paper size", "Line length", "Link margins", "Space above the text"]
      .map((label) => ({ label, undo: true, discrete: true })));
  });

  it("compares with the project's own layout when it has one", () => {
    const f = fixture();
    const own = { ...base, mode: "pages", zoom: 110, margin: 120 } as PageLayout;
    f.bridge.current.current = { ...f.project, pageLayout: own };
    handlersFor(f).onLayoutChange({ ...own, zoom: 130 });
    expect(f.calls[0].undo).toEqual({ label: "Zoom", undo: false, discrete: true });
  });

  it("leaves undo off when only mode or zoom changed, on when anything else did", () => {
    const f = fixture();
    const h = handlersFor(f);
    h.onLayoutChange({ ...base, mode: "pages" });
    h.onLayoutChange({ ...base, zoom: 140 });
    h.onLayoutChange({ ...base, mode: "pages", zoom: 140 });
    h.onLayoutChange({ ...base, mode: "pages", paper: "a4" } as PageLayout);
    expect(f.calls.map((c) => c.undo?.undo)).toEqual([false, false, false, true]);
  });

  it("with no change from the layout undo is off", () => {
    const f = fixture();
    handlersFor(f).onLayoutChange(base);
    expect(f.calls[0].undo).toEqual({ label: "Page layout", undo: false, discrete: true });
  });

  it("sets the layout alone when neither the margin nor the margins changed", () => {
    const f = fixture();
    handlersFor(f).onLayoutChange({ ...base, zoom: 130 });
    const project = { ...f.project, pageLayout: { ...base, margin: marginPx }, documentSettings: { marginInches: 1 } };
    const next = f.calls[0].change(project);
    expect(next).toEqual({ ...project, pageLayout: { ...base, zoom: 130 } });
  });

  it("moves the export margins with a ruler edit (exported given)", () => {
    const f = fixture();
    const exported = { top: 1.5, right: 1, bottom: 1, left: 1 };
    const layout = { ...base, margin: 144, margins: { top: 144, right: 96, bottom: 96, left: 96 } } as PageLayout;
    handlersFor(f).onLayoutChange(layout, exported);
    const next = f.calls[0].change(f.project);
    expect(next.pageLayout).toBe(layout);
    expect(next.documentSettings).toEqual({ marginInches: 1.5, margins: exported });
  });

  it("derives marginInches from the screen margin when the margin changed without exported margins", () => {
    const f = fixture();
    const layout = { ...base, margin: 144 } as PageLayout;
    handlersFor(f).onLayoutChange(layout);
    const next = f.calls[0].change({ ...f.project, documentSettings: { fontSize: 12 } as never });
    expect(next.documentSettings).toEqual({ fontSize: 12, marginInches: 1.5 });
  });

  it("treats a missing project layout as the default margin of the document settings", () => {
    const f = fixture();
    const layout = { ...base, margin: marginPx } as PageLayout; // same margin as the project falls back to
    handlersFor(f).onLayoutChange(layout);
    const project = { ...f.project, documentSettings: { marginInches: 1 } };
    expect(f.calls[0].change(project).documentSettings).toEqual({ marginInches: 1 });
    expect(f.calls[0].change(project).pageLayout).toBe(layout);
  });

  it("treats changed margins with the same margin as a ruler edit", () => {
    const f = fixture();
    const layout = { ...base, margins: { top: 10, right: 10, bottom: 10, left: 10 } } as PageLayout;
    handlersFor(f).onLayoutChange(layout, { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 });
    const project = { ...f.project, pageLayout: { ...base, margin: marginPx } };
    const next = f.calls[0].change(project);
    expect(next.documentSettings).toEqual({ marginInches: 0.1, margins: { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 } });
  });
});

// SC-7: the stale-write guard. Each handler checks, in order and before anything else: epoch, project, the entry
// still present, and (in the mode) that its mount is still the live holder. A dropped call logs and writes nothing.
describe("SC-7 guards on every handler", () => {
  const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => {});
  afterEach(() => vi.restoreAllMocks());

  it.each(all)("%s does nothing when its entry is no longer in the open project (c)", (_name, run) => {
    const warn = quiet();
    const f = fixture();
    f.bridge.current.current = { ...f.project, entries: f.project.entries.filter((e) => e.id !== f.who.entryId) };
    run(handlersFor(f));
    expect(f.calls).toHaveLength(0);
    expect(f.notices).toHaveLength(0);
    expect(f.bridge.pendingContentChange.current).toBeNull();
    expect(warn).toHaveBeenCalledWith("Stale write dropped", expect.objectContaining({ entryId: f.who.entryId, reason: "entry" }));
  });

  it.each(all)("%s does nothing when isLive says its mount is retired (d)", (_name, run) => {
    const warn = quiet();
    const f = fixture();
    run(handlersFor(f, { ...f.who, isLive: () => false, mount: 7 }));
    expect(f.calls).toHaveLength(0);
    expect(f.notices).toHaveLength(0);
    expect(f.bridge.pendingContentChange.current).toBeNull();
    expect(warn).toHaveBeenCalledWith("Stale write dropped", { entryId: f.who.entryId, mountEpoch: 0, mount: 7, reason: "mount" });
  });

  it.each(all)("%s checks epoch, project and entry before it asks isLive, and logs the first reason", (_name, run) => {
    const warn = quiet();
    for (const [reason, setUp] of [
      ["epoch", (f: ReturnType<typeof fixture>) => { f.bridge.editorEpochRef.current = 9; }],
      ["project", (f: ReturnType<typeof fixture>) => { f.bridge.current.current = { ...newProject("Other") }; }],
      ["entry", (f: ReturnType<typeof fixture>) => { f.bridge.current.current = { ...f.project, entries: [] }; }],
    ] as const) {
      warn.mockClear();
      const f = fixture();
      setUp(f);
      const isLive = vi.fn(() => false);
      run(handlersFor(f, { ...f.who, isLive }));
      expect(isLive).not.toHaveBeenCalled();
      expect(f.calls).toHaveLength(0);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][1]).toMatchObject({ reason });
    }
  });

  it.each(all)("%s acts when isLive says live, exactly as without it", (name, run) => {
    const f = fixture();
    run(handlersFor(f, { ...f.who, isLive: () => true }));
    if (name === "delete") expect(f.bridge.pendingContentChange.current).not.toBeNull();
    else expect(f.calls).toHaveLength(1);
  });
});

describe("SC-7 guard rows: Origin, Lifetime, Membership", () => {
  afterEach(() => vi.restoreAllMocks());

  /** A project with sections A and B, the mode's mounts, editor slots as App keeps them, and a recorded mutate. */
  function mode() {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const f = fixture();
    let project = f.project;
    const [a, b] = [f.project.entries[0], f.second];
    const slots: Record<string, unknown> = {};
    const owners = new Map<string, MountToken>();
    const editorRef: { current: unknown } = { current: null };
    const focused = { current: a.id };
    const status: Record<string, unknown> = {};
    const carets: string[] = [];
    f.bridge.mutate = (change, edit, undo) => {
      f.calls.push({ change, edit, undo });
      project = change(project);
      f.bridge.current.current = project;
      return null;
    };
    const mounts = createMounts(() => f.bridge.editorEpochRef.current);
    const deps = {
      mounts,
      bridge: f.bridge,
      projectId: f.project.id,
      mountEpoch: 0,
      registerEditor: (id: string, editor: unknown, token: MountToken) => {
        if (claimSlot(slots, owners, id, editor, token) && id === focused.current) editorRef.current = editor;
      },
      setPageStatus: (id: string, s: unknown) => { status[id] = s; },
      onCaret: (id: string) => { carets.push(id); },
    };
    return { f, a, b, slots, editorRef, focused, status, carets, mounts, deps, project: () => project };
  }
  const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } as JSONContent);

  it("Origin: A's valid edit, delivered while B is the active entry, changes A exactly once and B not at all", () => {
    const m = mode();
    const bindA = bindSection(m.deps as never, m.a);
    const bindB = bindSection(m.deps as never, m.b);
    bindB.onFocus(); // the caret moves to B: B is the active entry
    m.focused.current = m.b.id;
    expect(m.carets).toEqual([m.b.id]);
    const bBefore = m.project().entries.find((e) => e.id === m.b.id);
    bindA.write.onEdit(doc("A typed"), "A typed", transaction);
    expect(m.f.calls).toHaveLength(1);
    expect(m.f.calls[0].edit?.entryId).toBe(m.a.id);
    expect(m.project().entries.find((e) => e.id === m.a.id)!.text).toBe("A typed");
    expect(m.project().entries.find((e) => e.id === m.b.id)).toBe(bBefore);
  });

  it("Lifetime: mount 1's late events, replayed before and after its cleanup, change nothing; mount 2 stays registered and its text wins", () => {
    const m = mode();
    const one = bindSection(m.deps as never, m.a);
    const ed1 = { name: "editor 1" };
    one.onEditorReady(ed1 as never);
    expect(m.slots[m.a.id]).toBe(ed1);
    // Mount 2 opens (supersedes at once) and registers before mount 1's cleanup has run.
    const two = bindSection(m.deps as never, m.a);
    const ed2 = { name: "editor 2" };
    two.onEditorReady(ed2 as never);
    expect(m.editorRef.current).toBe(ed2);
    const replay = () => {
      one.onEditorReady(ed1 as never);
      one.onEditorReady(null);
      one.onFocus();
      one.onPageStatus({ current: 9, total: 9 });
      one.write.onFootnoteTextChange!("typed", "stale");
      one.write.onFootnoteDelete!("empty");
      one.write.onEdit(doc("stale"), "stale", transaction);
    };
    replay(); // before mount 1's cleanup
    one.revoke();
    replay(); // after it
    expect(one.isLive()).toBe(false);
    expect(m.f.calls).toHaveLength(0);
    expect(m.f.bridge.pendingContentChange.current).toBeNull();
    expect(m.carets).toEqual([]);
    expect(m.status[m.a.id]).toBeUndefined();
    expect(m.slots[m.a.id]).toBe(ed2);
    expect(m.editorRef.current).toBe(ed2);
    // Mount 2's own signals go through.
    two.onPageStatus({ current: 1, total: 2 });
    expect(m.status[m.a.id]).toEqual({ current: 1, total: 2 });
    two.onFocus();
    expect(m.carets).toEqual([m.a.id]);
    two.write.onEdit(doc("mount 2"), "mount 2", transaction);
    expect(m.f.calls).toHaveLength(1);
    expect(m.project().entries.find((e) => e.id === m.a.id)!.text).toBe("mount 2");
  });

  it("Lifetime: revoking the replacement first brings no older mount back", () => {
    const m = mode();
    const one = bindSection(m.deps as never, m.a);
    const two = bindSection(m.deps as never, m.a);
    two.revoke();
    one.write.onEdit(doc("stale"), "stale", transaction);
    one.onEditorReady({ name: "editor 1" } as never);
    expect(one.isLive()).toBe(false);
    expect(m.mounts.holder(m.a.id)).toBeNull();
    expect(m.f.calls).toHaveLength(0);
    expect(m.slots[m.a.id]).toBeUndefined();
  });

  it("Lifetime with real editors: mount 1's first edit is dropped with its held repair; mount 2 writes its own repair and its edit exactly once", () => {
    const m = mode();
    const table: JSONContent = {
      type: "table",
      content: [
        { type: "tableRow", content: [cellOf("a"), cellOf("b"), cellOf("c", { rowspan: 2 })] },
        { type: "tableRow", content: [cellOf("d")] },
      ],
    };
    const stored: JSONContent = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Intro" }] }, table] };
    m.f.bridge.current.current = { ...m.project(), entries: m.project().entries.map((e) => e.id === m.a.id ? { ...e, content: stored } : e) };
    const start = m.f.bridge.current.current!;
    const sent: Transaction[] = [];
    const mountBody = (binding: ReturnType<typeof bindSection>) => {
      const editor = headless(stored, (content, text, tr) => { sent.push(tr); binding.write.onEdit(content, text, tr); });
      holdOnMount(editor);
      editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
      binding.onEditorReady(editor);
      return editor;
    };
    const one = bindSection(m.deps as never, m.a);
    const ed1 = mountBody(one);
    const two = bindSection(m.deps as never, m.a); // supersedes mount 1
    const ed2 = mountBody(two);
    expect(heldRepair(ed1)).toBeDefined();
    expect(heldRepair(ed2)).toBeDefined();
    // Mount 1's first edit arrives late: dropped, nothing written; its held repair goes with it.
    typeAt(ed1, 2, "X");
    expect(sent).toHaveLength(1);
    expect(m.f.calls).toHaveLength(0);
    expect(m.f.bridge.current.current).toBe(start);
    one.revoke();
    one.onEditorReady(null);
    expect(m.slots[m.a.id]).toBe(ed2);
    expect(m.editorRef.current).toBe(ed2);
    // Mount 2's first edit, typed at its own caret, writes its own repair plus its edit, once.
    ed2.view.dispatch(ed2.state.tr.setSelection(TextSelection.create(ed2.state.doc, 2)));
    expect(m.f.calls, "a selection writes nothing").toHaveLength(0);
    ed2.view.dispatch(closeHistory(ed2.state.tr.insertText("Y")));
    expect(m.f.calls).toHaveLength(1);
    const written = m.f.calls[0].edit!.transaction;
    expect(written.before.eq(ed2.schema.nodeFromJSON(stored)), "mapped from the stored document").toBe(true);
    expect(written.doc.eq(ed2.state.doc)).toBe(true);
    const saved = m.project().entries.find((e) => e.id === m.a.id)!;
    expect(saved.content).toEqual(ed2.getJSON());
    expect(saved.text).toContain("IYntro");
    expect(saved.text).not.toContain("X");
    expect((saved.content.content ?? []).at(-1)?.type, "the trailing paragraph rides with the edit").toBe("paragraph");
    expect(heldRepair(ed2)).toBeUndefined();
    expect(undoDepth(ed2.state), "only the typed step is in Undo").toBe(1);
    expect(ed2.state.selection.from).toBe(3);
    typeAt(ed2, 3, "Z");
    expect(m.f.calls).toHaveLength(2);
    expect(m.f.calls[1].edit!.transaction.before.eq(written.doc), "later edits are ordinary").toBe(true);
    ed1.destroy();
    ed2.destroy();
  });

  it("Membership: after A is deleted, A's pending callbacks recreate, edit and save nothing", () => {
    const m = mode();
    const bound = bindSection(m.deps as never, m.a);
    const h = makeWriterHandlers(m.f.bridge, { ...m.f.who, isLive: bound.isLive });
    const gone = { ...m.project(), entries: m.project().entries.filter((e) => e.id !== m.a.id), order: m.project().order.filter((id) => id !== m.a.id) };
    m.f.bridge.current.current = gone;
    bound.write.onEdit(doc("late"), "late", transaction);
    bound.write.onFootnoteTextChange!("typed", "late");
    bound.write.onFootnoteDelete!("empty");
    h.onDocumentSettingsChange({ pageNumbers: "bottom" } as never);
    h.onLayoutChange({ ...defaultPageLayout, zoom: 130 });
    expect(m.f.calls).toHaveLength(0);
    expect(m.f.bridge.pendingContentChange.current).toBeNull();
    expect(m.f.bridge.current.current).toBe(gone);
    expect(gone.entries.some((e) => e.id === m.a.id)).toBe(false);
  });

  it("Membership: a project opened with the same entry id takes none of A's pending callbacks", () => {
    const m = mode();
    const bound = bindSection(m.deps as never, m.a);
    const twin: Project = { ...m.project(), id: "another-project-with-the-same-entry-ids" };
    m.f.bridge.current.current = twin;
    bound.write.onEdit(doc("late"), "late", transaction);
    bound.write.onFootnoteTextChange!("typed", "late");
    bound.write.onFootnoteDelete!("empty");
    expect(m.f.calls).toHaveLength(0);
    expect(m.f.bridge.current.current).toBe(twin);
  });
});

const cellOf = (text: string, attrs: Record<string, unknown> = {}): JSONContent =>
  ({ type: "tableCell", attrs, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
/** A section's editor as the app makes it (SC-22's headless body), sending its edits to `onEdit`. */
function headless(content: JSONContent, onEdit: (content: JSONContent, text: string, tr: Transaction) => void) {
  const noop = () => {};
  const ports = {
    onEdit,
    focusModeRef: { current: false },
    proseCheckRef: { current: false },
    itemRef: { current: { ...entry("section", "A"), content } },
    analysisRevisionRef: { current: { entryId: "a", revision: 0 } },
    dismissedIssuesRef: { current: new Set<string>() },
    settingsRef: { current: undefined },
    shortcutsRef: { current: {} },
    actionCtxRef: { current: {} },
    writerRootRef: { current: null },
    setTableMenuAt: noop, setProseIssues: noop, setProsePage: noop, setProsePending: noop, setProseUnavailable: noop, setTick: noop,
  } as unknown as SectionPorts;
  return createSectionEditor(content, "Writing editor, A", () => ports);
}
const typeAt = (editor: ReturnType<typeof headless>, pos: number, text: string) =>
  editor.view.dispatch(closeHistory(editor.state.tr.insertText(text, pos)));

// layout-cases (card F3): what onLayoutChange does to the whole project, pinned before its body moved to
// page/applyLayout.ts.
describe("onLayoutChange, the whole resulting project", () => {
  const own = { ...defaultPageLayout, mode: "pages", margin: 96 } as PageLayout;
  const start = () => {
    const f = fixture();
    const project: Project = { ...f.project, pageLayout: own, documentSettings: { fontSize: 12 } };
    f.bridge.current.current = project;
    return { f, project };
  };

  it("margin drag: the margin and the export margin move together, one step", () => {
    const { f, project } = start();
    f.bridge.pointerInput.current = true;
    handlersFor(f).onLayoutChange({ ...own, margin: 120 });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].undo).toEqual({ label: "Margins", undo: true, discrete: false, group: "ruler drag: margin" });
    expect(f.calls[0].change(project)).toEqual({
      ...project,
      pageLayout: { ...own, margin: 120 },
      documentSettings: { fontSize: 12, marginInches: 1.25 },
    });
  });

  it("four-side margins: screen and export margins in one step", () => {
    const { f, project } = start();
    f.bridge.pointerInput.current = true;
    const margins = { top: 120, right: 96, bottom: 96, left: 72 };
    const exported = { top: 1.25, right: 1, bottom: 1, left: 0.75 };
    handlersFor(f).onLayoutChange({ ...own, margins }, exported);
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].undo).toEqual({ label: "Margins", undo: true, discrete: false, group: "ruler drag: margins" });
    expect(f.calls[0].change(project)).toEqual({
      ...project,
      pageLayout: { ...own, margins },
      documentSettings: { fontSize: 12, marginInches: 1.25, margins: exported },
    });
  });

  it("paper: only the layout changes, and Undo takes it back", () => {
    const { f, project } = start();
    const layout = { ...own, paper: "a4" } as PageLayout;
    handlersFor(f).onLayoutChange(layout);
    expect(f.calls[0].undo).toEqual({ label: "Paper size", undo: true, discrete: true });
    expect(f.calls[0].change(project)).toEqual({ ...project, pageLayout: layout });
  });

  it("zoom only: only the layout changes, and Undo skips it", () => {
    const { f, project } = start();
    const layout = { ...own, zoom: 130 };
    handlersFor(f).onLayoutChange(layout);
    expect(f.calls[0].undo).toEqual({ label: "Zoom", undo: false, discrete: true });
    expect(f.calls[0].change(project)).toEqual({ ...project, pageLayout: layout });
  });
});

// layout-cases (card F3): typing in the footer box is one undo step, checked on the real undo stack.
describe("onDocumentSettingsChange, one typing burst is one undo step", () => {
  it.each(["pageHeaderText", "pageFooterText"] as const)("two quick %s keystrokes undo together", (key) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(1_900_000_000_000));
    const f = fixture();
    const start: Project = { ...f.project, documentSettings: { fontSize: 12 } };
    let open = start;
    f.bridge.current = { get current() { return open; }, set current(p) { open = p!; } };
    f.bridge.mutate = (change, _edit, undo) => {
      const before = open;
      open = { ...change(before), revision: before.revision + 1 };
      if (undo?.undo) pushUndo({ label: undo.label!, before, at: Date.now(), afterProject: open });
      return null;
    };
    const h = handlersFor(f);
    h.onDocumentSettingsChange({ [key]: "S" });
    vi.advanceTimersByTime(300);
    h.onDocumentSettingsChange({ [key]: "Si" });

    const steps = timelineOf(open.id).done as Step[];
    expect(steps).toHaveLength(1);
    expect(applyPatch(open, steps[0].patch, "undo").documentSettings).toEqual({ fontSize: 12 });
  });
});
