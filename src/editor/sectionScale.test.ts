import { describe, expect, it } from "vitest";
import v8 from "node:v8";
import vm from "node:vm";
import { Editor, type JSONContent } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";

const runMeasure = process.env.SC_MEASURE === "1" ? it : it.skip;

// The card's command passes no node flags, so the collector is reached from inside the
// test: turn on --expose-gc for this process and take `gc` from a fresh context.
function exposeGc(): (() => void) | null {
  try {
    v8.setFlagsFromString("--expose-gc");
    const gc = vm.runInNewContext("gc") as unknown;
    return typeof gc === "function" ? (gc as () => void) : null;
  } catch {
    return null;
  }
}

// Each section gets its own flat text, as sections parsed from a saved project do (one
// shared string would let every editor point at the same bytes and hide their heap).
function make1500WordDoc(n: number): JSONContent {
  const words = Array.from({ length: 1500 }, (_, i) => `w${n}x${i % 101}`).join(" ");
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: words }] }],
  };
}

function createHeadless(content: JSONContent): Editor {
  const editor = new Editor({
    element: null,
    injectCSS: false,
    content,
    extensions: [...documentExtensions()],
  });
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  return editor;
}

/** Types one character at the start of the document; returns its time in ms. */
function typeOne(editor: Editor): number {
  const t0 = performance.now();
  const { tr } = editor.state;
  tr.setSelection(TextSelection.create(tr.doc, 1));
  tr.insertText("a", 1);
  editor.view.dispatch(tr);
  return performance.now() - t0;
}

const r = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

function stats(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
  return { n: s.length, median: r(at(0.5)), min: r(s[0]), max: r(s[s.length - 1]) };
}

describe("SC-3: headless editor scale", () => {
  runMeasure("measures create time, single-char typing time, and heap for 1, 24, and 200 editors", () => {
    const docs = Array.from({ length: 200 }, (_, n) => make1500WordDoc(n));
    const content = docs[0];
    const gc = exposeGc();
    const heapNow = () => {
      gc?.();
      gc?.();
      return process.memoryUsage().heapUsed;
    };

    // Warm-up: create, type in and destroy a few editors so the timings below are not
    // the first run of the parser, the schema and the plugins.
    for (let i = 0; i < 5; i++) {
      const ed = createHeadless(content);
      for (let k = 0; k < 20; k++) typeOne(ed);
      ed.destroy();
    }

    // One 1,500-word editor created on its own, 15 times.
    const singleCreate: number[] = [];
    for (let i = 0; i < 15; i++) {
      const t0 = performance.now();
      const ed = createHeadless(content);
      singleCreate.push(performance.now() - t0);
      ed.destroy();
    }

    const REPEATS = 5;
    const TYPED = 20;
    const results: Record<string, unknown> = {};
    for (const count of [1, 24, 200]) {
      const createMs: number[] = [];
      const typeMs: number[] = [];
      const heapPerEditorMb: number[] = [];
      for (let rep = 0; rep < REPEATS; rep++) {
        const before = heapNow();
        const t0 = performance.now();
        const editors: Editor[] = [];
        for (let i = 0; i < count; i++) editors.push(createHeadless(docs[i]));
        createMs.push(performance.now() - t0);
        // One character at a time in one editor, with count - 1 others alive.
        for (let k = 0; k < TYPED; k++) typeMs.push(typeOne(editors[0]));
        const after = heapNow();
        heapPerEditorMb.push((after - before) / count / (1024 * 1024));
        for (const ed of editors) ed.destroy();
      }
      results[count] = {
        createMs: stats(createMs),
        typeMsPerChar: stats(typeMs),
        heapPerEditorMb: stats(heapPerEditorMb),
      };
    }

    process.stdout.write(
      `SC3-HEADLESS gc=${gc ? "exposed" : "unavailable (heap figures unreliable)"} ` +
        `singleCreateMs=${JSON.stringify(stats(singleCreate))} ` +
        `byCount=${JSON.stringify(results)}\n`,
    );
    expect(Object.keys(results)).toHaveLength(3);
  }, 600_000);
});
