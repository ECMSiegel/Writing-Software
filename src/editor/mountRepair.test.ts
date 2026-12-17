import { afterEach, describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { closeHistory, undoDepth } from "@tiptap/pm/history";
import { documentExtensions } from "./extensions";
import { tableIsValid } from "./tables";
import { createCommentAnchor, withCommentRevisions } from "./commentAnchors";
import { createSectionEditor, type SectionPorts } from "./useSectionEditor";
import type { Annotation, Project } from "../model";
import {
  MOUNT_REPAIR,
  composeHeld,
  heldRepair,
  holdOnMount,
  isHolding,
  isMountRepair,
  normalizeOnMount,
} from "./mountRepair";

// SC-22: a section's own repairs on load (the table repair and TrailingNode's empty last paragraph) are made once,
// kept out of Undo, held locally, and written with the writer's first real edit as one exact mapping.

const p = (text?: string): JSONContent =>
  text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" };
const cell = (text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: "tableCell", attrs, content: [p(text)] });
const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });
const wholeTable: JSONContent = { type: "table", content: [row(cell("a"), cell("b")), row(cell("c"), cell("d"))] };
// The loaded-hole table of tables.test.ts ("a table loaded with a hole").
const holedTable: JSONContent = { type: "table", content: [row(cell("a"), cell("b"), cell("c", { rowspan: 2 })), row(cell("d"))] };
const LAST: Record<string, JSONContent> = {
  table: wholeTable,
  image: { type: "image", attrs: { assetId: "a".repeat(64), alt: "picture" } },
  bulletList: { type: "bulletList", content: [{ type: "listItem", content: [p("one")] }] },
  orderedList: { type: "orderedList", content: [{ type: "listItem", content: [p("one")] }] },
  heading: { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "A heading" }] },
  blockquote: { type: "blockquote", content: [p("quoted")] },
  codeBlock: { type: "codeBlock", content: [{ type: "text", text: "code" }] },
  horizontalRule: { type: "horizontalRule" },
  "loaded-hole table": holedTable,
};
const doc = (...blocks: JSONContent[]): JSONContent => ({ type: "doc", content: blocks });

const editors: Editor[] = [];
afterEach(() => { for (const e of editors.splice(0)) e.destroy(); });

const withPlugins = (editor: Editor) =>
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));

/**
 * The two shapes an editor is normalised in: "mounted" has its plugins already (the app's useEditor mounts in its
 * constructor), "unmounted" gets them afterwards (SC-21's retained editor, mounted later by its slot).
 */
type Shape = "mounted" | "unmounted";
function make(content: JSONContent, shape: Shape | "today") {
  const editor = new Editor({ element: null, extensions: documentExtensions(), content });
  editors.push(editor);
  if (shape === "unmounted") holdOnMount(editor);
  withPlugins(editor);
  if (shape === "mounted") holdOnMount(editor);
  return editor;
}

/** Every batch (root plus appended) the editor applies from now on. */
function record(editor: Editor) {
  const batches: Transaction[][] = [];
  editor.on("transaction", ({ transaction, appendedTransactions }) => batches.push([transaction, ...appendedTransactions]));
  return batches;
}
const selectOnly = (editor: Editor) =>
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1)));
/** A typed letter at `pos`, its own undo step. */
const typeAt = (editor: Editor, pos: number, text: string) =>
  editor.view.dispatch(closeHistory(editor.state.tr.insertText(text, pos)));
const tables = (node: PMNode) => {
  const found: PMNode[] = [];
  node.descendants((n) => { if (n.type.name === "table") found.push(n); return n.type.name !== "table"; });
  return found;
};
const appendedDocChanges = (batches: Transaction[][]) => batches.flatMap((b) => b.slice(1)).filter((t) => t.docChanged).length;
/** Where `needle` starts in `node`'s text. */
const posOf = (node: PMNode, needle: string) => {
  let at = -1;
  node.descendants((n, pos) => {
    if (at < 0 && n.isText && n.text!.includes(needle)) at = pos + n.text!.indexOf(needle);
    return at < 0;
  });
  if (at < 0) throw new Error(`"${needle}" not found`);
  return at;
};

describe("normalizeOnMount (a): one transaction, outside Undo, after which nothing appends a document change", () => {
  for (const shape of ["mounted", "unmounted"] as const)
    for (const kind of Object.keys(LAST)) {
      it(`${shape}: a section ending in ${kind}`, () => {
        const content = doc(p(`Ends in ${kind}`), LAST[kind]);
        const probe = new Editor({ element: null, extensions: documentExtensions(), content });
        editors.push(probe);
        const tr = normalizeOnMount(probe.state);
        expect(tr, "a repair is made").not.toBeNull();
        expect(isMountRepair(tr!)).toBe(true);
        expect(tr!.getMeta(MOUNT_REPAIR)).toBe(true);
        expect(tr!.getMeta("addToHistory")).toBe(false);
        expect(tr!.doc.lastChild!.type.name).toBe("paragraph");
        for (const table of tables(tr!.doc)) expect(tableIsValid(table), "rectangular").toBe(true);

        const editor = make(content, shape);
        const normalised = editor.state.doc;
        // Two editors build two schemas, so compare as JSON.
        expect(normalised.toJSON(), "the editor holds the normalised document").toEqual(tr!.doc.toJSON());
        expect(undoDepth(editor.state)).toBe(0);
        const batches = record(editor);
        selectOnly(editor);
        expect(editor.state.doc.eq(normalised), "a selection-only transaction changes nothing").toBe(true);
        editor.emit("create", { editor });
        expect(batches.length, "create (the table extension's onCreate) dispatches nothing").toBe(1);
        typeAt(editor, 1, "Z");
        expect(appendedDocChanges(batches), "no appended document change").toBe(0);
        expect(editor.state.doc.lastChild!.type.name).toBe("paragraph");
      });
    }

  it("a section ending in a paragraph, with whole tables, gives null", () => {
    const editor = new Editor({ element: null, extensions: documentExtensions(), content: doc(p("x"), wholeTable, p("y")) });
    editors.push(editor);
    expect(normalizeOnMount(editor.state)).toBeNull();
  });
});

describe("(b) undo depth", () => {
  it("after normalising and two separate typed steps, Undo holds exactly 2", () => {
    const editor = make(doc(p("Intro"), wholeTable), "mounted");
    selectOnly(editor);
    typeAt(editor, 1, "A");
    typeAt(editor, 1, "B");
    expect(undoDepth(editor.state)).toBe(2);
  });

  it("today (no normaliser) the trailing paragraph is an undo step of its own: 3", () => {
    const editor = make(doc(p("Intro"), wholeTable), "today");
    selectOnly(editor);
    typeAt(editor, 1, "A");
    typeAt(editor, 1, "B");
    expect(undoDepth(editor.state)).toBe(3);
  });
});

// A section with a loaded-hole table, a paragraph after it holding a comment, and a rule last: both repairs.
const SECTION = doc(p("Intro"), holedTable, p("Noted words here"), { type: "horizontalRule" });
const entryId = "entry-1";
const stamp = "2026-12-16T12:00:00.000Z";
function projectWith(content: JSONContent, annotations: Annotation[] = []): Project {
  return {
    id: "project-1", title: "SC-22", createdAt: stamp, updatedAt: stamp, revision: 1, order: [entryId],
    entries: [{ id: entryId, kind: "section", title: "One", content, contentRevision: 4, text: "", updatedAt: stamp, origin: null }],
    annotations,
  };
}
function comment(loaded: PMNode): Annotation {
  const from = posOf(loaded, "Noted");
  const anchor = createCommentAnchor(loaded, from, from + "Noted".length, 4);
  if (!anchor) throw new Error("bad anchor");
  return { id: "c1", entryId, quote: "Noted", text: "Check", resolved: false, createdAt: stamp, kind: "comment", anchor };
}
/** The section opened, its repair held, and the loaded document parsed as the save would parse it. */
function opened() {
  const editor = make(SECTION, "mounted");
  const held = heldRepair(editor);
  if (!held) throw new Error("no repair held");
  const loaded = editor.schema.nodeFromJSON(SECTION);
  const normalised = editor.state.doc;
  return { editor, held, loaded, normalised, batches: record(editor) };
}
/** The positions of `pos` mapped through every transaction, in order. */
const mapThrough = (pos: number, transactions: readonly Transaction[]) =>
  transactions.reduce((at, t) => t.mapping.map(at), pos);
function commentAfter(loaded: PMNode, editor: Editor, transaction: Transaction) {
  const previous = projectWith(SECTION, [comment(loaded)]);
  const next = { ...previous, entries: [{ ...previous.entries[0], content: editor.getJSON() }] };
  return withCommentRevisions(previous, next, { entryId, transaction }).annotations![0].anchor!;
}

describe("composeHeld: the held repair and the first real edit as one exact mapping", () => {
  it("(c) before is the loaded document, doc the edit's, a position after the table maps as repair then edit, time the edit's", () => {
    const { editor, held, loaded, batches } = opened();
    expect(held[0].before.eq(loaded), "the repair starts at the loaded document").toBe(true);
    typeAt(editor, 1, "X");
    const edit = batches.at(-1)!;
    const composed = composeHeld(held, edit);
    expect(composed.before.eq(loaded)).toBe(true);
    expect(composed.doc.eq(editor.state.doc)).toBe(true);
    expect(composed.docChanged).toBe(true);
    const noted = posOf(loaded, "Noted");
    const expected = mapThrough(noted, [...held, ...edit]);
    expect(composed.mapping.map(noted)).toBe(expected);
    expect(composed.doc.textBetween(expected, expected + 5)).toBe("Noted");
    expect(composed.time).toBe(edit[0].time);
  });

  it("(d) withCommentRevisions keeps the comment after the table attached and moved; the edit's own transaction detaches it (today)", () => {
    const { editor, held, loaded, batches } = opened();
    typeAt(editor, 1, "X");
    const edit = batches.at(-1)!;
    const composed = composeHeld(held, edit);
    const kept = commentAfter(loaded, editor, composed);
    expect(kept.status).toBe("attached");
    expect(kept.from).toBe(mapThrough(posOf(loaded, "Noted"), [...held, ...edit]));
    expect(commentAfter(loaded, editor, edit[0]).status).toBe("detached");
  });

  it("(e) Undo after the edit removes only the edit: the repaired table and the trailing paragraph stay", () => {
    const { editor, normalised } = opened();
    typeAt(editor, 1, "X");
    editor.commands.undo();
    expect(editor.state.doc.eq(normalised)).toBe(true);
    expect(tables(editor.state.doc).every(tableIsValid)).toBe(true);
    expect(editor.state.doc.lastChild!.type.name).toBe("paragraph");
    expect(undoDepth(editor.state)).toBe(0);
  });

  const firstEdits: [string, (editor: Editor) => void][] = [
    ["removes the trailing paragraph (TrailingNode puts it back)", (editor) => {
      const { doc: d } = editor.state;
      const last = d.content.size - d.lastChild!.nodeSize;
      editor.view.dispatch(closeHistory(editor.state.tr.insertText("X", 1).delete(last + 1, d.content.size + 1)));
    }],
    ["pastes a holed table (the table repairs append)", (editor) => {
      const table = editor.schema.nodeFromJSON(holedTable);
      const after = editor.state.doc.firstChild!.nodeSize;
      editor.view.dispatch(closeHistory(editor.state.tr.insert(after, table).setMeta("uiEvent", "paste")));
    }],
  ];
  for (const [name, act] of firstEdits)
    it(`(f) a first edit that ${name}: the batch carries the appended steps`, () => {
      const { editor, held, loaded, normalised, batches } = opened();
      act(editor);
      const edit = batches.at(-1)!;
      expect(edit.slice(1).some((t) => t.docChanged), "an appended document change").toBe(true);
      const composed = composeHeld(held, edit, editor.state.doc);
      expect(composed.before.eq(loaded)).toBe(true);
      expect(composed.doc.eq(editor.state.doc)).toBe(true);
      expect(composed.doc.toJSON()).toEqual(editor.getJSON());
      const anchor = commentAfter(loaded, editor, composed);
      expect(anchor.status).toBe("attached");
      expect(anchor.from).toBe(mapThrough(posOf(loaded, "Noted"), [...held, ...edit]));
      expect(editor.state.doc.textBetween(anchor.from, anchor.to)).toBe("Noted");
      // Dropping the appended transactions loses the editor's document.
      expect(composeHeld(held, edit.slice(0, 1)).doc.eq(editor.state.doc)).toBe(false);
      expect(() => composeHeld(held, edit.slice(0, 1), editor.state.doc)).toThrow();
      editor.commands.undo();
      expect(editor.state.doc.eq(normalised), "Undo takes back the edit and what it appended").toBe(true);
    });

  it("a gap between the batches is refused before anything is published", () => {
    const { editor, held } = opened();
    const other = make(doc(p("Elsewhere")), "mounted");
    const batches = record(other);
    typeAt(other, 1, "Y");
    expect(() => composeHeld(held, batches.at(-1)!)).toThrow();
    expect(heldRepair(editor), "still held").toBe(held);
  });
});

describe("the body's update path with a held repair (createSectionEditor, the same callbacks as useSectionEditor)", () => {
  function body(content: JSONContent, hold: boolean) {
    const edits: { content: JSONContent; transaction: Transaction }[] = [];
    const noop = () => {};
    const ports = {
      onEdit: (c: JSONContent, _t: string, transaction: Transaction) => edits.push({ content: c, transaction }),
      focusModeRef: { current: false },
      proseCheckRef: { current: false },
      itemRef: { current: { id: entryId, kind: "section", title: "One", content, text: "", updatedAt: stamp, origin: null } },
      analysisRevisionRef: { current: { entryId, revision: 0 } },
      dismissedIssuesRef: { current: new Set<string>() },
      settingsRef: { current: undefined },
      shortcutsRef: { current: {} },
      actionCtxRef: { current: {} },
      writerRootRef: { current: null },
      setTableMenuAt: noop, setProseIssues: noop, setProsePage: noop, setProsePending: noop, setProseUnavailable: noop, setTick: noop,
    } as unknown as SectionPorts;
    const editor = createSectionEditor(content, "Writing editor, One", () => ports);
    editors.push(editor);
    if (hold) holdOnMount(editor);
    withPlugins(editor);
    return { editor, edits };
  }

  it("held: nothing is written on load or by selection; the first real edit writes the repair and the edit once", () => {
    const { editor, edits } = body(SECTION, true);
    expect(isHolding(editor)).toBe(true);
    selectOnly(editor);
    editor.emit("create", { editor });
    expect(edits.length).toBe(0);
    typeAt(editor, 1, "X");
    expect(edits.length).toBe(1);
    const loaded = editor.schema.nodeFromJSON(SECTION);
    expect(edits[0].transaction.before.eq(loaded)).toBe(true);
    expect(edits[0].transaction.doc.eq(editor.state.doc)).toBe(true);
    expect(edits[0].content).toEqual(editor.getJSON());
    expect(heldRepair(editor)).toBeUndefined();
    typeAt(editor, 1, "Y");
    expect(edits.length).toBe(2);
    expect(edits[1].transaction.before.eq(edits[0].transaction.doc), "later edits are ordinary").toBe(true);
  });

  it("not held (outside the mode): today's root-only check, the trailing paragraph is not reported on its own", () => {
    const { editor, edits } = body(doc(p("Intro"), wholeTable), false);
    expect(isHolding(editor)).toBe(false);
    selectOnly(editor);
    expect(editor.state.doc.lastChild!.type.name, "TrailingNode added it").toBe("paragraph");
    expect(edits.length).toBe(0);
    typeAt(editor, 1, "X");
    expect(edits.length).toBe(1);
  });
});
