import { afterEach, describe, expect, it, vi } from "vitest";
import type { Transaction } from "@tiptap/pm/state";
import type { JSONContent } from "@tiptap/react";
import { entry, newProject, type Project } from "../model";
import { defaultPageLayout, type PageLayout } from "../editor/formatting";
import { editorSettings } from "../research/documentSettingsDefaults";
import { makeWriterHandlers, type WriterBridge } from "./writerBridge";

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
    mutate: (change, edit, undo) => { calls.push({ change, edit, undo }); },
    notifyUndo: (text) => { notices.push(text); },
  };
  const who = { mountEpoch: 0, projectId: project.id, entryId: project.entries[0].id };
  return { project, second, bridge, calls, notices, who };
}

const handlersFor = (f: ReturnType<typeof fixture>, who = f.who) => makeWriterHandlers(f.bridge, who);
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
    expect(f.calls[0].undo).toBeUndefined();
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
      expect(f.calls[0].undo).toEqual({ label: "Delete footnote", undo: true });
      expect(f.notices).toEqual(["Deleted footnote"]);
    }
  });

  it("passes { label, undo: true } and notifies only when the amendment has an undoLabel", () => {
    const withLabel = fixture();
    withLabel.bridge.pendingContentChange.current = { projectId: withLabel.project.id, entryId: withLabel.who.entryId, amend: (p) => p, undoLabel: "Delete footnote" };
    handlersFor(withLabel).onEdit({ type: "doc" }, "t", transaction);
    expect(withLabel.calls[0].undo).toEqual({ label: "Delete footnote", undo: true });
    expect(withLabel.notices).toEqual(["Deleted footnote"]);

    const without = fixture();
    without.bridge.pendingContentChange.current = { projectId: without.project.id, entryId: without.who.entryId, amend: (p) => p };
    handlersFor(without).onEdit({ type: "doc" }, "t", transaction);
    expect(without.calls[0].undo).toBeUndefined();
    expect(without.notices).toEqual([]);
  });

  it("calls mutate before notifyUndo", () => {
    const f = fixture();
    const order: string[] = [];
    f.bridge.mutate = () => { order.push("mutate"); };
    f.bridge.notifyUndo = () => { order.push("notify"); };
    f.bridge.pendingContentChange.current = { projectId: f.project.id, entryId: f.who.entryId, amend: (p) => p, undoLabel: "Delete footnote" };
    handlersFor(f).onEdit({ type: "doc" }, "t", transaction);
    expect(order).toEqual(["mutate", "notify"]);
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
    expect(f.calls[0].undo).toEqual({ label: "Delete footnote", undo: true });
    // the record leaves in the same revision as the content change
    expect(f.calls[0].change(f.project).research!.footnotes.map((n) => n.id)).toEqual(["typed", "cited"]);
    expect(f.notices).toEqual(["Deleted footnote"]);
  });
});

describe("onFootnoteTextChange", () => {
  it("replaces only that footnote's text and calls mutate with no edit and no undo", () => {
    const f = fixture();
    handlersFor(f).onFootnoteTextChange("typed", "rewritten");
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].edit).toBeUndefined();
    expect(f.calls[0].undo).toBeUndefined();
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
    expect(f.calls[0].undo).toEqual({ label: "Page header text", undo: true });
    expect(f.calls[0].edit).toBeUndefined();
    const base = { ...f.project, documentSettings: { fontSize: 12 } as never };
    expect(f.calls[0].change(base).documentSettings).toEqual({ fontSize: 12, pageHeaderText: "Chapter" });
  });

  it("labels any other patch with its keys and JSON", () => {
    const f = fixture();
    const patch = { pageNumbers: "bottom", firstPageDifferent: true } as never;
    handlersFor(f).onDocumentSettingsChange(patch);
    expect(f.calls[0].undo).toEqual({ label: `Page setup: pageNumbers, firstPageDifferent ${JSON.stringify(patch)}`, undo: true });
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

  it("labels a margin change 'Ruler drag:' while the pointer is down", () => {
    const f = fixture();
    f.bridge.pointerInput.current = true;
    handlersFor(f).onLayoutChange({ ...base, margin: marginPx + 24 });
    expect(f.calls[0].undo).toEqual({ label: "Ruler drag: margin", undo: true });
  });

  it("labels a margin change 'Ruler key <time>:' from the keyboard", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(1_900_000_000_000));
    const f = fixture();
    f.bridge.pointerInput.current = false;
    handlersFor(f).onLayoutChange({ ...base, margins: { top: 1, right: 2, bottom: 3, left: 4 } });
    expect(f.calls[0].undo).toEqual({ label: "Ruler key 1900000000000: margins", undo: true });
  });

  it("joins margin and margins with ' + ' and names a ruler label even when other keys changed too", () => {
    const f = fixture();
    f.bridge.pointerInput.current = true;
    handlersFor(f).onLayoutChange({ ...base, margin: marginPx + 24, margins: { top: 1, right: 1, bottom: 1, left: 1 }, zoom: 150 });
    expect(f.calls[0].undo).toEqual({ label: "Ruler drag: margin + margins", undo: true });
  });

  it("labels other changes 'Page layout: <keys> <json>'", () => {
    const f = fixture();
    const layout = { ...base, paper: "a4", lineLength: 80 } as PageLayout;
    handlersFor(f).onLayoutChange(layout);
    expect(f.calls[0].undo).toEqual({
      label: `Page layout: ${["paper", "lineLength"].filter((k) => k in layout).join(", ")} ${JSON.stringify(layout)}`,
      undo: true,
    });
  });

  it("compares with the project's own layout when it has one", () => {
    const f = fixture();
    const own = { ...base, mode: "pages", zoom: 110, margin: 120 } as PageLayout;
    f.bridge.current.current = { ...f.project, pageLayout: own };
    handlersFor(f).onLayoutChange({ ...own, zoom: 130 });
    expect(f.calls[0].undo).toEqual({ label: `Page layout: zoom ${JSON.stringify({ ...own, zoom: 130 })}`, undo: false });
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

  it("with no change from the layout undo is off and the label has no keys", () => {
    const f = fixture();
    handlersFor(f).onLayoutChange(base);
    expect(f.calls[0].undo).toEqual({ label: `Page layout:  ${JSON.stringify(base)}`, undo: false });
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
