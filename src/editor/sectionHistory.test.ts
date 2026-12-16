import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { redo, undo } from "@tiptap/pm/history";
import { TextSelection } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";
import { createSectionHistoryKeeper, type SectionKey } from "./sectionHistory";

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
