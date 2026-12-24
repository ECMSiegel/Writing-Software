import { afterEach, describe, expect, it } from "vitest";
import { Editor, Extension } from "@tiptap/core";
import { undoDepth } from "@tiptap/pm/history";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import { newProject, type Project } from "../model";
import { documentExtensions } from "./extensions";
import { composeHeld } from "./mountRepair";
import { passRiders, rideWith, ridersOn, type ProjectRider } from "./projectRider";

const editors: Editor[] = [];
/** A headless editor with its plugins, and every update as a section would hand it on. */
function make(plugins: Plugin[] = []) {
  const updates: Transaction[] = [];
  const editor = new Editor({
    element: null,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "words" }] }] },
    extensions: [...documentExtensions(), Extension.create({ name: "test", addProseMirrorPlugins: () => plugins })],
    onUpdate: ({ transaction, appendedTransactions }) => {
      if (!transaction.docChanged) return;
      passRiders(transaction, appendedTransactions, transaction);
      updates.push(transaction);
    },
  });
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  editors.push(editor);
  return { editor, updates };
}
afterEach(() => { for (const e of editors.splice(0)) e.destroy(); });

const retitle = (word: string): ProjectRider => ({ label: `Add ${word}`, amend: (p) => ({ ...p, title: p.title + word }) });
const applied = (tr: Transaction, p: Project = { ...newProject("T"), title: "" }) => ridersOn(tr).reduce((next, r) => r.apply(next), p);
const letter = (editor: Editor, text: string, rider?: ProjectRider) =>
  editor.chain().command(({ tr }) => {
    if (rider) rideWith(tr, rider);
    tr.insertText(text, tr.doc.content.size - 1).setTime(1000);
    return true;
  }).run();

describe("a project change that rides on an editor change", () => {
  it("starts an undo event of its own, right beside a letter typed in the same half second", () => {
    const { editor } = make();
    letter(editor, "a");
    letter(editor, "b");
    expect(undoDepth(editor.state)).toBe(1);
    letter(editor, "c", retitle("x"));
    expect(undoDepth(editor.state)).toBe(2);
  });

  it("two riders reach the one transaction composed from a held repair, in order", () => {
    const { editor } = make();
    const repair = editor.state.tr.insert(editor.state.doc.content.size, editor.schema.nodes.paragraph.create());
    editor.view.updateState(editor.state.apply(repair));
    const tr = editor.state.tr.insertText("!", 1);
    rideWith(tr, retitle("one"));
    rideWith(tr, retitle("two"));
    const { transactions } = editor.state.applyTransaction(tr);
    const sent = composeHeld([repair], transactions);
    expect(sent).not.toBe(tr);
    passRiders(tr, transactions.slice(1), sent);
    expect(ridersOn(sent).map((r) => r.label)).toEqual(["Add one", "Add two"]);
    expect(applied(sent).title).toBe("onetwo");
  });

  it("`at` moves a position past what the editor's own plugins added", () => {
    const adds = new Plugin({ appendTransaction: (trs, _, state) => (trs.some((t) => t.docChanged && !t.getMeta("appendedTransaction")) ? state.tr.insertText(">>", 1) : null) });
    const { editor, updates } = make([adds]);
    const seen: number[] = [];
    letter(editor, "!", { label: "Where", amend: (p, at) => (seen.push(at(1), at(6)), p) });
    applied(updates[0]);
    expect(editor.getText()).toBe(">>words!");
    expect(seen).toEqual([3, 8]);
  });

  it("a chain that changes no text writes nothing", () => {
    const { editor, updates } = make();
    editor.chain().command(({ tr }) => { rideWith(tr, retitle("x")); return true; }).run();
    expect(updates).toEqual([]);
  });

  it("a transaction the editor refuses writes nothing", () => {
    const { editor, updates } = make([new Plugin({ filterTransaction: (tr) => !tr.docChanged })]);
    letter(editor, "a", retitle("x"));
    expect(updates).toEqual([]);
    expect(editor.getText()).toBe("words");
  });
});
