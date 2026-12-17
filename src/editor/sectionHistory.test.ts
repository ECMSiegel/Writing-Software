import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { redo, undo } from "@tiptap/pm/history";
import { TextSelection } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";
import type { Entry, Project } from "../model";
import { createSectionHistoryKeeper, evictionsFor, type SectionHistoryKeeper, type SectionHistoryPort, type SectionKey } from "./sectionHistory";
import { attachKept, type KeptView, type SectionPorts } from "./useSectionEditor";
import { heldRepair } from "./mountRepair";

const editors: Editor[] = [];

function makeEditor(content: JSONContent, injectCSS = false) {
  const editor = new Editor({
    element: null,
    injectCSS,
    content,
    extensions: [...documentExtensions()],
  });
  // Headless editors do not mount a view with plugins unless reconfigured.
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  editors.push(editor);
  return editor;
}

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

const emptyDoc = (): JSONContent => ({ type: "doc", content: [{ type: "paragraph" }] });

function typeAtEnd(editor: Editor, text: string, time?: number) {
  const { tr } = editor.state;
  const end = tr.doc.content.size - 1;
  tr.setSelection(TextSelection.create(tr.doc, end));
  tr.insertText(text, end);
  if (time !== undefined) tr.setTime(time);
  editor.view.dispatch(tr);
}

describe("SC-1: typing history across a remount", () => {
  it("step 2 (today's loss): constructing a fresh editor from copied JSON loses typing history", () => {
    const t0 = Date.now();
    const editorA = makeEditor(emptyDoc());
    typeAtEnd(editorA, "one", t0);
    typeAtEnd(editorA, "two", t0 + 1000);
    expect(editorA.state.doc.textContent).toBe("onetwo");

    const copied = editorA.getJSON();
    editorA.destroy();

    const editorB = makeEditor(copied);
    const canUndoB = undo(editorB.state, (tr) => editorB.view.dispatch(tr));
    expect(canUndoB).toBe(false);
    expect(editorB.state.doc.textContent).toBe("onetwo");
  });

  it("step 3 (negative control): two editors have distinct schemas and reconfiguring A's state with B's plugins retains A's schema", () => {
    const editorA = makeEditor(emptyDoc());
    const editorB = makeEditor(emptyDoc());
    expect(editorA.schema).not.toBe(editorB.schema);

    const reconfigured = editorA.state.reconfigure({ plugins: editorB.extensionManager.plugins });
    expect(reconfigured.schema).toBe(editorA.schema);
    expect(reconfigured.schema).not.toBe(editorB.schema);
  });

  it("step 4: unmounting a retained editor preserves state, schema identity, and both undo/redo groups", () => {
    const t0 = Date.now();
    const editorA = makeEditor(emptyDoc(), false);
    typeAtEnd(editorA, "one", t0);
    typeAtEnd(editorA, "two", t0 + 1000);
    expect(editorA.state.doc.textContent).toBe("onetwo");

    const stateBefore = editorA.state;
    const schemaBefore = editorA.state.schema;
    editorA.unmount();
    expect(editorA.state).toBe(stateBefore);
    expect(editorA.state.schema).toBe(schemaBefore);

    const dispatch = (tr: Parameters<typeof editorA.state.apply>[0]) => {
      editorA.view.dispatch(tr);
    };
    expect(undo(editorA.state, dispatch)).toBe(true);
    expect(editorA.state.doc.textContent).toBe("one");
    expect(undo(editorA.state, dispatch)).toBe(true);
    expect(editorA.state.doc.textContent).toBe("");
    expect(redo(editorA.state, dispatch)).toBe(true);
    expect(editorA.state.doc.textContent).toBe("one");
    expect(redo(editorA.state, dispatch)).toBe(true);
    expect(editorA.state.doc.textContent).toBe("onetwo");
  });

  it("step 5: keeper park/resume preserves undo for that section, leaves others untouched, refuses changed content, and cleans up on mismatch/forget", () => {
    const keeper = createSectionHistoryKeeper();
    const key1: SectionKey = { projectId: "p1", entryId: "e1", epoch: 1 };
    const key2: SectionKey = { projectId: "p1", entryId: "e2", epoch: 1 };

    const t0 = Date.now();
    const ed1 = makeEditor(emptyDoc());
    typeAtEnd(ed1, "alpha", t0);
    typeAtEnd(ed1, "beta", t0 + 1000);
    const snap1 = ed1.getJSON();

    const ed2 = makeEditor(emptyDoc());
    typeAtEnd(ed2, "gamma", t0);
    const snap2 = ed2.getJSON();

    keeper.park(key1, ed1);
    keeper.park(key2, ed2);
    expect(keeper.size).toBe(2);

    // Exclusive checkout on resume: size drops by 1 and second resume misses.
    const resumed1 = keeper.resume(key1, snap1);
    expect(resumed1).toBe(ed1);
    expect(keeper.size).toBe(1);
    expect(keeper.resume(key1, snap1)).toBeNull();

    // Undo on resumed1 affects only ed1; ed2 remains parked and untouched.
    expect(undo(resumed1!.state, (tr) => resumed1!.view.dispatch(tr))).toBe(true);
    expect(resumed1!.state.doc.textContent).toBe("alpha");
    expect(ed2.state.doc.textContent).toBe("gamma");

    // Wrong projectId or epoch misses without destroying ed2.
    const destroySpy2 = vi.spyOn(ed2, "destroy");
    expect(keeper.resume({ projectId: "p2", entryId: "e2", epoch: 1 }, snap2)).toBeNull();
    expect(keeper.resume({ projectId: "p1", entryId: "e2", epoch: 2 }, snap2)).toBeNull();
    expect(keeper.size).toBe(1);
    expect(destroySpy2).not.toHaveBeenCalled();

    // Changed content refuses, forgets, and destroys once.
    const changed: JSONContent = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "different" }] }] };
    expect(keeper.resume(key2, changed)).toBeNull();
    expect(keeper.size).toBe(0);
    expect(destroySpy2).toHaveBeenCalledTimes(1);

    // Replacement on park destroys old editor once; forget by partial key destroys matching entries.
    const ed3a = makeEditor(emptyDoc());
    const ed3b = makeEditor(emptyDoc());
    const destroySpy3a = vi.spyOn(ed3a, "destroy");
    const destroySpy3b = vi.spyOn(ed3b, "destroy");
    keeper.park(key1, ed3a);
    keeper.park(key1, ed3b);
    expect(destroySpy3a).toHaveBeenCalledTimes(1);
    expect(keeper.size).toBe(1);

    const ed4 = makeEditor(emptyDoc());
    const destroySpy4 = vi.spyOn(ed4, "destroy");
    keeper.park({ projectId: "p2", entryId: "e4", epoch: 1 }, ed4);
    expect(keeper.size).toBe(2);
    keeper.forget({ projectId: "p1" });
    expect(keeper.size).toBe(1);
    expect(destroySpy3b).toHaveBeenCalledTimes(1);
    expect(destroySpy4).not.toHaveBeenCalled();

    keeper.forgetAll();
    expect(keeper.size).toBe(0);
    expect(destroySpy4).toHaveBeenCalledTimes(1);
  });

  it("step 5b: invalid JSON content in resume() destroys once, forgets, and returns null", () => {
    const keeper = createSectionHistoryKeeper();
    const key: SectionKey = { projectId: "p1", entryId: "e-bogus", epoch: 1 };
    const ed = makeEditor(emptyDoc());
    const destroySpy = vi.spyOn(ed, "destroy");

    keeper.park(key, ed);
    expect(keeper.size).toBe(1);

    const bogus: JSONContent = { type: "doc", content: [{ type: "bogus" }] };
    expect(keeper.resume(key, bogus)).toBeNull();
    expect(keeper.size).toBe(0);
    expect(destroySpy).toHaveBeenCalledTimes(1);
  });

  it("step 6: measures park+resume timing and heap after parking 200 sections of 1,500 words with 20 typing steps", () => {
    const keeper = createSectionHistoryKeeper();
    const words1500 = Array.from({ length: 1500 }, (_, i) => `w${i % 97}`).join(" ");
    const baseContent: JSONContent = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: words1500 }] }],
    };

    const gc = (globalThis as { gc?: () => void }).gc;
    const measureRun = () => {
      if (gc) gc();
      const beforeHeap = process.memoryUsage().heapUsed;
      const tBase = Date.now();
      let parkResumeUs = 0;
      for (let s = 0; s < 200; s++) {
        const ed = new Editor({ element: null, injectCSS: false, content: baseContent, extensions: [...documentExtensions()] });
        ed.view.updateState(ed.state.reconfigure({ plugins: ed.extensionManager.plugins }));
        for (let step = 0; step < 20; step++) {
          typeAtEnd(ed, " x", tBase + step * 1000);
        }
        const key: SectionKey = { projectId: "bench", entryId: `s${s}`, epoch: 1 };
        if (s === 0) {
          const snap = ed.getJSON();
          const t0 = performance.now();
          keeper.park(key, ed);
          const resumed = keeper.resume(key, snap);
          parkResumeUs = (performance.now() - t0) * 1000;
          expect(resumed).toBe(ed);
          keeper.park(key, ed);
        } else {
          keeper.park(key, ed);
        }
      }
      if (gc) gc();
      const deltaBytes = process.memoryUsage().heapUsed - beforeHeap;
      keeper.forgetAll();
      return { deltaBytes, parkResumeUs };
    };

    const runs = gc ? [measureRun()] : [measureRun(), measureRun(), measureRun()];
    const deltas = runs.map((r) => r.deltaBytes).sort((a, b) => a - b);
    const times = runs.map((r) => r.parkResumeUs).sort((a, b) => a - b);
    const medianMb = Math.round((deltas[Math.floor(deltas.length / 2)] / (1024 * 1024)) * 100) / 100;
    const medianUs = Math.round(times[Math.floor(times.length / 2)] * 10) / 10;
    console.log(`SC1-MEASURE medianHeapMb=${medianMb} parkPlusResumeUs=${medianUs} gc=${Boolean(gc)}`);
    expect(keeper.size).toBe(0);
  }, 60_000);
});

describe("SC-9 step 2 (a): resume refuses a parked editor on its own content check", () => {
  const para = (text: string): JSONContent => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
  const cases: [string, JSONContent, JSONContent][] = [
    ["the text differs", { type: "doc", content: [para("alpha beta")] }, { type: "doc", content: [para("alpha")] }],
    [
      "only an attribute differs (heading level)",
      { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Title" }] }, para("Body")] },
      { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] }, para("Body")] },
    ],
    [
      "the stored content lacks the editor's trailing paragraph (SC-21b)",
      { type: "doc", content: [para("Intro"), { type: "horizontalRule" }, para("")] },
      { type: "doc", content: [para("Intro"), { type: "horizontalRule" }] },
    ],
  ];
  for (const [what, parkedContent, entryContent] of cases) {
    it(`under the same key, ${what}: refused, forgotten and destroyed once; matching content resumes`, () => {
      const keeper = createSectionHistoryKeeper();
      const key: SectionKey = { projectId: "p1", entryId: "e1", epoch: 3 };

      // Positive control under the same key: the entry's own content resumes the very editor.
      const control = makeEditor(parkedContent);
      keeper.park(key, control);
      expect(keeper.resume(key, control.getJSON())).toBe(control);

      const ed = makeEditor(parkedContent);
      const destroy = vi.spyOn(ed, "destroy");
      keeper.park(key, ed);
      // The mismatching content is valid for the schema, so the parse cannot be what refuses it.
      expect(() => ed.state.schema.nodeFromJSON(entryContent).check()).not.toThrow();
      expect(keeper.resume(key, entryContent)).toBeNull();
      expect(keeper.size).toBe(0);
      expect(destroy).toHaveBeenCalledTimes(1);
      // Exclusive: a later resume with the right content finds nothing.
      expect(keeper.resume(key, parkedContent)).toBeNull();
    });
  }
});

describe("SC-9 step 2 (b): evictionsFor lists the entries whose content changed or that were removed", () => {
  const doc = (...texts: string[]): JSONContent => ({
    type: "doc",
    content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
  });
  const entry = (id: string, content: JSONContent, extra: Partial<Entry> = {}): Entry => ({
    id,
    kind: "section",
    title: id,
    content,
    contentRevision: 1,
    text: "",
    updatedAt: "2026-12-17T00:00:00.000Z",
    origin: null,
    ...extra,
  });
  const project = (entries: Entry[], extra: Partial<Project> = {}): Project => ({
    id: "p1",
    title: "P",
    createdAt: "2026-12-17T00:00:00.000Z",
    updatedAt: "2026-12-17T00:00:00.000Z",
    revision: 1,
    order: entries.map((e) => e.id),
    entries,
    ...extra,
  });

  it("lists an entry whose content changed (same contentRevision) and an entry removed, in before's order", () => {
    const a = entry("a", doc("one"));
    const b = entry("b", doc("two"));
    const c = entry("c", doc("three"));
    const before = project([a, b, c]);
    const after = project([{ ...a, content: doc("one changed") }, c]);
    expect(evictionsFor(before, after)).toEqual(["a", "b"]);
  });

  it("lists content changes a text compare would miss: an attribute, a mark, one more empty paragraph", () => {
    const heading = (level: number): JSONContent => ({
      type: "doc",
      content: [{ type: "heading", attrs: { level }, content: [{ type: "text", text: "T" }] }],
    });
    const marked: JSONContent = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "one", marks: [{ type: "bold" }] }] }],
    };
    const trailing: JSONContent = { type: "doc", content: [...doc("one").content!, { type: "paragraph" }] };
    const before = project([entry("h", heading(1)), entry("m", doc("one")), entry("t", doc("one"))]);
    const after = project([entry("h", heading(2)), entry("m", marked), entry("t", trailing)]);
    expect(evictionsFor(before, after)).toEqual(["h", "m", "t"]);
  });

  it("never lists an entry whose content is unchanged", () => {
    const a = entry("a", doc("one", "two"));
    const b = entry("b", {
      type: "doc",
      content: [{ type: "heading", attrs: { level: 2, textAlign: null }, content: [{ type: "text", text: "T" }] }],
    });
    const c = entry("c", doc("three"));
    const before = project([a, b, c]);
    const after = project(
      [
        // the same object
        c,
        // a new object with equal content, and title, revision, group and dates changed
        entry("a", JSON.parse(JSON.stringify(a.content)) as JSONContent, {
          title: "Renamed",
          contentRevision: 7,
          group: "g1",
          text: "different text field",
          updatedAt: "2026-12-18T00:00:00.000Z",
          synopsis: "s",
        }),
        // equal content written with its keys in another order
        entry("b", {
          content: [{ content: [{ text: "T", type: "text" }], attrs: { textAlign: null, level: 2 }, type: "heading" }],
          type: "doc",
        }),
        // an entry added
        entry("d", doc("new")),
      ],
      { revision: 9, order: ["c", "a", "b", "d"], title: "Renamed project" },
    );
    expect(evictionsFor(before, after)).toEqual([]);
  });

  it("treats a key holding undefined as absent (it is not saved), and nothing changed as nothing listed", () => {
    const a = entry("a", { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] });
    const withUndefined = entry("a", {
      type: "doc",
      content: [{ type: "paragraph", attrs: undefined, content: [{ type: "text", text: "x", marks: undefined }] }],
    });
    expect(evictionsFor(project([a]), project([withUndefined]))).toEqual([]);
    expect(evictionsFor(project([a]), project([a]))).toEqual([]);
  });
});

describe("SC-9: a kept section editor between bodies (attachKept, handBack, rekey, dispose)", () => {
  const para = (text: string): JSONContent => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
  const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
  const entryOf = (id: string, content: JSONContent): Entry =>
    ({ id, kind: "section", title: id, text: "", content, updatedAt: "", origin: null }) as Entry;
  const none = () => {};
  // The open project's sections as App holds them: each attach shows its entry's saved content, each taken write lands here.
  const saved = new Map<string, JSONContent>();
  const savedOf = (key: SectionKey) => saved.get(key.entryId) ?? null;
  const portsFor = (writes: JSONContent[], take: (content: JSONContent) => void): SectionPorts => ({
    onEdit: (content: JSONContent) => {
      writes.push(content);
      take(content);
    },
    focusModeRef: { current: false }, proseCheckRef: { current: false },
    itemRef: { current: entryOf("e1", doc()) }, analysisRevisionRef: { current: { entryId: "e1", revision: 0 } },
    dismissedIssuesRef: { current: new Set() }, settingsRef: { current: undefined }, shortcutsRef: { current: {} },
    actionCtxRef: { current: {} }, writerRootRef: { current: null },
    setTableMenuAt: none, setProseIssues: none, setProsePage: none, setProsePending: none, setProseUnavailable: none, setTick: none,
  }) as unknown as SectionPorts;
  // Headless view: the plugins a page mount would configure, and Editor.unmount.
  const headless: KeptView = {
    mount: (e) => e.view.updateState(e.state.reconfigure({ plugins: e.extensionManager.plugins })),
    unmount: (e) => e.unmount(),
  };
  let epochNow = 0;
  const kept: Editor[] = [];
  afterEach(() => {
    epochNow = 0;
    saved.clear();
    vi.restoreAllMocks(); // a case that fails before its own restore leaves no spy behind
    for (const e of kept.splice(0)) e.destroy();
  });
  const makeKeeper = () => createSectionHistoryKeeper(() => epochNow, savedOf);
  function portOver(keeper: SectionHistoryKeeper, epoch = 0): SectionHistoryPort {
    const key = (entryId: string): SectionKey => ({ projectId: "p1", entryId, epoch });
    return {
      resume: (id, content) => keeper.resume(key(id), content),
      lend: (id, editor) => keeper.lend(key(id), editor),
      park: (id, editor) => keeper.handBack(key(id), editor) === null,
    };
  }
  /** A body showing `entry` (saved as given); its writes land in the open project unless `dropWrites` (a stale write). */
  const attach = (port: SectionHistoryPort, entry: Entry, writes: JSONContent[] = [], dropWrites = false) => {
    saved.set(entry.id, entry.content);
    const take = (content: JSONContent) => { if (!dropWrites) saved.set(entry.id, content); };
    const on = attachKept(port, entry, "Writing editor, e1", () => portsFor(writes, take), headless);
    kept.push(on.editor);
    return on;
  };
  const typeTwo = (editor: Editor) => {
    typeAtEnd(editor, "one", 1_000);
    typeAtEnd(editor, "two", 5_000);
  };
  const undoAll = (editor: Editor) => {
    const texts: string[] = [];
    while (undo(editor.state, (tr) => editor.view.dispatch(tr))) texts.push(editor.state.doc.textContent);
    return texts;
  };

  it("parks on leaving and resumes the very editor with both undo steps; the writes went through the attached body", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    const writes: JSONContent[] = [];
    const first = attach(port, entryOf("e1", doc(para("x"))), writes);
    expect(first.resumed).toBe(false);
    typeTwo(first.editor);
    expect(writes.length).toBe(2);
    first.detach();
    expect(keeper.size).toBe(1);
    const second = attach(port, entryOf("e1", writes[1]));
    expect(second.resumed).toBe(true);
    expect(second.editor).toBe(first.editor);
    expect(keeper.size).toBe(0);
    expect(undoAll(second.editor)).toEqual(["xone", "x"]);
  });

  it("step 2 (c): a body whose editor holds a repair made on load that no edit has written is not parked: destroyed once", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    // A section ending in a rule: its trailing paragraph is a held repair (SC-22) until the first edit.
    const content = doc(para("Intro"), { type: "horizontalRule" });
    const on = attach(port, entryOf("e1", content));
    expect(heldRepair(on.editor)).toBeTruthy();
    const destroy = vi.spyOn(on.editor, "destroy");
    on.detach();
    expect(keeper.size).toBe(0);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(port.resume("e1", content)).toBeNull();
    // Control: once an edit has written the repair, the same section parks.
    const writes: JSONContent[] = [];
    const typed = attach(port, entryOf("e1", content), writes);
    typeAtEnd(typed.editor, "a", 1_000);
    expect(heldRepair(typed.editor)).toBeFalsy();
    typed.detach();
    expect(keeper.size).toBe(1);
    expect(port.resume("e1", writes[0])).toBe(typed.editor);
  });

  it("step 2 (c), the held-repair check alone: handed back with its whole document saved, it is still not parked", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    const on = attach(port, entryOf("e1", doc(para("Intro"), { type: "horizontalRule" })));
    expect(heldRepair(on.editor)).toBeTruthy();
    const destroy = vi.spyOn(on.editor, "destroy");
    // The content check passes here (the editor's own document is the saved one), so only the held repair refuses.
    saved.set("e1", on.editor.getJSON());
    expect(keeper.handBack({ projectId: "p1", entryId: "e1", epoch: 0 }, on.editor)).toBe("held repair");
    expect(keeper.size).toBe(0);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("StrictMode replay (attach, detach, attach in one commit) keeps the same editor, its view and its history", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    const entry = entryOf("e1", doc(para("x")));
    const a = attach(port, entry);
    a.detach();
    const b = attach(port, entry);
    expect(b.editor).toBe(a.editor);
    typeTwo(b.editor);
    b.detach();
    const c = attach(port, entryOf("e1", b.editor.getJSON()));
    expect(c.editor).toBe(a.editor);
    expect(undoAll(c.editor)).toEqual(["xone", "x"]);
  });

  it("rapid reuse: a retired attachment's late cleanup neither parks nor destroys nor forgets its successor's editor", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    const entry = entryOf("e1", doc(para("x")));
    const a = attach(port, entry);
    a.detach();
    const b = attach(port, entry); // resumed: the same editor, now b's
    const destroy = vi.spyOn(b.editor, "destroy");
    a.detach(); // late: b holds the editor
    expect(destroy).not.toHaveBeenCalled();
    expect(keeper.size).toBe(0);
    typeAtEnd(b.editor, "y", 1_000);
    b.detach();
    expect(keeper.size).toBe(1);
    // A successor that made its own editor (nothing parked) is not forgotten by the retired one's cleanup.
    const keeper2 = makeKeeper();
    const port2 = portOver(keeper2);
    const old = attach(port2, entry);
    const successor = attach(port2, entry); // old never detached: nothing to resume, a new editor
    expect(successor.editor).not.toBe(old.editor);
    const oldDestroy = vi.spyOn(old.editor, "destroy");
    old.detach(); // not this section's editor any more: its own editor goes, nothing else
    expect(oldDestroy).toHaveBeenCalledTimes(1);
    successor.detach();
    expect(keeper2.size).toBe(1);
    expect(port2.resume("e1", entry.content)).toBe(successor.editor);
  });

  it("final destruction: an editor out under an epoch that is no longer live, or after dispose, is destroyed, never parked", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper, 0);
    const entry = entryOf("e1", doc(para("x")));
    const a = attach(port, entry);
    epochNow = 1; // App remounted every editor
    const destroyA = vi.spyOn(a.editor, "destroy");
    a.detach();
    expect(destroyA).toHaveBeenCalledTimes(1);
    expect(keeper.size).toBe(0);
    const port1 = portOver(keeper, 1);
    const b = attach(port1, entryOf("e2", doc(para("y"))));
    const parked = attach(port1, entryOf("e3", doc(para("z"))));
    parked.detach();
    expect(keeper.size).toBe(1);
    const destroyParked = vi.spyOn(parked.editor, "destroy");
    keeper.dispose();
    expect(keeper.size).toBe(0);
    expect(destroyParked).toHaveBeenCalledTimes(1);
    const destroyB = vi.spyOn(b.editor, "destroy");
    b.detach();
    expect(destroyB).toHaveBeenCalledTimes(1);
    expect(keeper.size).toBe(0);
  });

  it("a change the editor never reported (no update event) is not parked", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    const a = attach(port, entryOf("e1", doc(para("x"))));
    const { state } = a.editor.state.applyTransaction(a.editor.state.tr.insertText("!", 1));
    a.editor.view.updateState(state);
    a.detach();
    expect(keeper.size).toBe(0);
  });

  it("rekey after a remount: a parked editor whose document is still the saved one moves to the new epoch; the others go", () => {
    const keeper = makeKeeper();
    const port0 = portOver(keeper, 0);
    const same = attach(port0, entryOf("e1", doc(para("x"))));
    typeTwo(same.editor);
    same.detach();
    const changed = attach(port0, entryOf("e2", doc(para("y"))));
    changed.detach();
    const destroyChanged = vi.spyOn(changed.editor, "destroy");
    epochNow = 1;
    keeper.rekey("p1", 1, (entryId) => entryId === "e1");
    expect(destroyChanged).toHaveBeenCalledTimes(1);
    expect(keeper.size).toBe(1);
    expect(port0.resume("e1", same.editor.getJSON())).toBeNull(); // the old epoch's key finds nothing
    const back = attach(portOver(keeper, 1), entryOf("e1", same.editor.getJSON()));
    expect(back.editor).toBe(same.editor);
    expect(undoAll(back.editor)).toEqual(["xone", "x"]);
  });

  // SC-9 repair: an editor parks only when the open project still has its section and holds its document.
  const dropWarnings = (warn: { mock: { calls: unknown[][] } }) =>
    warn.mock.calls.filter((call) => String(call[0]).startsWith("Section history dropped"));

  it("repair, removed: a live editor whose section the open project no longer has is destroyed once, not parked", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    const on = attach(port, entryOf("e1", doc(para("x"))));
    typeTwo(on.editor);
    saved.delete("e1"); // deleted from the sidebar while live
    keeper.outsideChange("p1", "e1");
    const destroy = vi.spyOn(on.editor, "destroy");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    on.detach();
    expect(keeper.size).toBe(0);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(dropWarnings(warn)).toEqual([]);
    warn.mockRestore();
    expect(port.resume("e1", on.editor.getJSON())).toBeNull();
  });

  it("repair, changed: a live editor whose section was changed outside it is destroyed once, not parked, with no warning", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    const on = attach(port, entryOf("e1", doc(para("x"))));
    typeTwo(on.editor);
    saved.set("e1", doc(para("omega"))); // Replace in project while live, not remounted
    keeper.outsideChange("p1", "e1");
    const destroy = vi.spyOn(on.editor, "destroy");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    on.detach();
    expect(keeper.size).toBe(0);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(dropWarnings(warn)).toEqual([]);
    warn.mockRestore();
  });

  it("repair: a write the open project did not take (stale() dropped it) is not parked, and the drop is warned", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    const writes: JSONContent[] = [];
    const on = attach(port, entryOf("e1", doc(para("x"))), writes, true);
    typeAtEnd(on.editor, "lost", 1_000);
    expect(writes.length).toBe(1); // reported to the body, never saved
    const destroy = vi.spyOn(on.editor, "destroy");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    on.detach();
    expect(keeper.size).toBe(0);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(dropWarnings(warn).length).toBe(1);
    warn.mockRestore();
  });

  it("repair: typing and leaving at once parks the editor: the last keystroke is saved before the check reads the project", () => {
    const keeper = makeKeeper();
    const port = portOver(keeper);
    const entry = entryOf("e1", doc(para("x")));
    const on = attach(port, entry);
    typeAtEnd(on.editor, "one", 1_000);
    typeAtEnd(on.editor, "two", 5_000);
    on.detach(); // no wait: the body's props still show "x", the open project already has "xonetwo"
    expect(keeper.size).toBe(1);
    expect(saved.get("e1")).toEqual(on.editor.getJSON());
    const back = attach(port, entryOf("e1", saved.get("e1")!));
    expect(back.editor).toBe(on.editor);
    expect(undoAll(back.editor)).toEqual(["xone", "x"]);
  });
});
