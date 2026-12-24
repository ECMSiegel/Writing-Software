import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/react";
import { documentExtensions } from "./extensions";
import { runAction } from "../actions/registry";
import type { AppContext } from "../actions/context";
import { Find, closeFind, findNext, findPrevious, findKey, getFind, openFind, replaceAll, replaceAllPending, clearReplaceAllPending, replaceCurrent, requestFind, setFind, setReplacement, showReplace, takePendingFind } from "./find";

vi.mock("./restorePlace", () => ({ followCaret: () => {} })); // a headless editor has no page to scroll

const editors: Editor[] = [];
function make(content: JSONContent) {
  const editor = new Editor({ element: null, content, extensions: [...documentExtensions(), Find] });
  // A headless editor runs no plugins: give it the ones a mounted editor has.
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  editors.push(editor);
  return editor;
}
afterEach(() => { for (const e of editors.splice(0)) e.destroy(); });

const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const t = (text: string, marks?: JSONContent["marks"]): JSONContent => ({ type: "text", text, ...(marks ? { marks } : {}) });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const bold = [{ type: "bold" }];

describe("find plugin state", () => {
  it("finds matches across marks in one paragraph", () => {
    const e = make(doc(p(t("a ca"), t("tal", bold), t("og cat"))));
    setFind(e, { query: "catalog" });
    expect(getFind(e).matches).toHaveLength(1);
    expect(e.state.doc.textBetween(getFind(e).matches[0].from, getFind(e).matches[0].to)).toBe("catalog");
  });

  it("is case-insensitive unless asked, and whole-word on request", () => {
    const e = make(doc(p(t("Cat cat concat"))));
    setFind(e, { query: "cat" });
    expect(getFind(e).matches).toHaveLength(3);
    setFind(e, { caseSensitive: true });
    expect(getFind(e).matches).toHaveLength(2);
    setFind(e, { caseSensitive: false, wholeWord: true });
    expect(getFind(e).matches).toHaveLength(2);
  });

  it("finds text inside table cells and never spans a footnote marker", () => {
    const e = make(doc(
      { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [p(t("needle here"))] }] }] },
      p(t("ne"), { type: "footnoteReference", attrs: { id: "n1" } }, t("edle")),
    ));
    setFind(e, { query: "needle" });
    expect(getFind(e).matches).toHaveLength(1);
  });

  it("finds the plain-I word when the same paragraph holds a dotted capital I", () => {
    const e = make(doc(p(t("\u0130stanbul and Istanbul"))));
    setFind(e, { query: "istanbul" });
    expect(getFind(e).matches).toHaveLength(1);
    expect(e.state.doc.textBetween(getFind(e).matches[0].from, getFind(e).matches[0].to)).toBe("Istanbul");
  });

  it("whole word on a query that starts with punctuation follows the bar's rule", () => {
    const e = make(doc(p(t("a-foo b"))));
    setFind(e, { query: "-foo", wholeWord: true });
    expect(getFind(e).matches).toHaveLength(1);
  });

  it("steps forward and back around the ends and selects the match", () => {
    const e = make(doc(p(t("x one x two x"))));
    setFind(e, { query: "x" });
    expect(getFind(e).current).toBe(0);
    findNext(e); findNext(e);
    expect(getFind(e).current).toBe(2);
    findNext(e);
    expect(getFind(e).current).toBe(0);
    findPrevious(e);
    expect(getFind(e).current).toBe(2);
    const { from, to } = e.state.selection;
    expect(e.state.doc.textBetween(from, to)).toBe("x");
  });

  it("keeps matches in step with edits", () => {
    const e = make(doc(p(t("a a"))));
    openFind(e, "a");
    e.view.dispatch(e.state.tr.insertText("a", 1));
    expect(getFind(e).matches).toHaveLength(3);
  });

  it("openFind opens the bar and can carry a query; closeFind closes it", () => {
    const e = make(doc(p(t("hello world"))));
    openFind(e, "world");
    expect(getFind(e).open).toBe(true);
    expect(getFind(e).matches).toHaveLength(1);
    closeFind(e);
    expect(getFind(e).open).toBe(false);
    expect(findKey.getState(e.state)?.query).toBe("world");
  });
});

describe("replace", () => {
  it("replaces the current match keeping the first character's marks, then moves on", () => {
    const e = make(doc(p(t("say "), t("hel", bold), t("lo and hello"))));
    setFind(e, { query: "hello" });
    replaceCurrent(e, "bye");
    expect(e.state.doc.textContent).toBe("say bye and hello");
    const node = e.state.doc.nodeAt(5)!;
    expect(node.marks.map((m) => m.type.name)).toEqual(["bold"]);
    expect(getFind(e).matches).toHaveLength(1);
  });

  it("replace all is one undo step", () => {
    const e = make(doc(p(t("a b a b a"))));
    setFind(e, { query: "a" });
    expect(replaceAll(e, "zz")).toBe(3);
    expect(e.state.doc.textContent).toBe("zz b zz b zz");
    e.commands.undo();
    expect(e.state.doc.textContent).toBe("a b a b a");
  });

  it("replace all right after typing is still its own undo step (T480)", () => {
    const e = make(doc(p()));
    e.view.dispatch(e.state.tr.insertText("a b a b a", 1)); // typing, a moment before the replace
    setFind(e, { query: "a" });
    expect(replaceAll(e, "zz")).toBe(3);
    e.commands.undo();
    expect(e.state.doc.textContent).toBe("a b a b a");
  });

  it("replace one right after typing is still its own undo step (T480)", () => {
    const e = make(doc(p()));
    e.view.dispatch(e.state.tr.insertText("a b a", 1));
    setFind(e, { query: "a" });
    replaceCurrent(e, "zz");
    e.commands.undo();
    expect(e.state.doc.textContent).toBe("a b a");
  });

  it("replace with nothing deletes, and footnote markers survive", () => {
    const e = make(doc(p(t("cut this"), { type: "footnoteReference", attrs: { id: "n1" } }, t(" and this"))));
    setFind(e, { query: "this" });
    replaceAll(e, "");
    expect(e.state.doc.textContent).toBe("cut  and ");
    let notes = 0;
    e.state.doc.descendants((n) => { if (n.type.name === "footnoteReference") notes++; });
    expect(notes).toBe(1);
  });
});

describe("find edge cases (T397 repair)", () => {
  it("treats regex-special characters as plain text", () => {
    const e = make(doc(p(t("a.b a+b (x) [y] a*b $5 ^ \\d a.b"))));
    for (const [q, n] of [["a.b", 2], ["a+b", 1], ["(x)", 1], ["[y]", 1], ["a*b", 1], ["$5", 1], ["^", 1], ["\\d", 1]] as const) {
      setFind(e, { query: q });
      expect(getFind(e).matches, q).toHaveLength(n);
    }
  });

  it("replaces in one pass when the replacement contains the query", () => {
    const e = make(doc(p(t("cat cat"))));
    setFind(e, { query: "cat" });
    replaceAll(e, "cats");
    expect(e.state.doc.textContent).toBe("cats cats");
    setFind(e, { query: "cats" });
    replaceCurrent(e, "cats and cats");
    expect(e.state.doc.textContent).toBe("cats and cats cats");
  });

  it("does not search again after every edit while the bar is closed, and does when it opens", () => {
    const e = make(doc(p(t("one two"))));
    openFind(e, "two");
    closeFind(e);
    e.view.dispatch(e.state.tr.insertText("two ", 1));
    expect(getFind(e).matches).toHaveLength(1); // not recomputed while closed
    openFind(e);
    expect(getFind(e).matches).toHaveLength(2);
  });

  it("hands a requested find only to the section it is for", () => {
    vi.stubGlobal("window", { dispatchEvent: () => true });
    requestFind("entry-b", "needle");
    expect(takePendingFind("entry-a")).toBeNull();
    expect(takePendingFind("entry-b")).toBe("needle");
    expect(takePendingFind("entry-b")).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("replace needs the replace row (T397 repair 2)", () => {
  const ctxOf = (e: Editor) => ({ editor: e }) as unknown as AppContext;
  it("Replace one and Replace all do nothing while the replace row is hidden", () => {
    const e = make(doc(p(t("one two one"))));
    openFind(e, "one");
    expect(runAction("edit.replaceAll", ctxOf(e))).toBe(false);
    expect(runAction("edit.replaceOne", ctxOf(e))).toBe(false);
    expect(e.state.doc.textContent).toBe("one two one");
  });

  it("ignores a replacement left from before the row was hidden", () => {
    const e = make(doc(p(t("one two one"))));
    openFind(e, "one", true);
    setReplacement(e, "X");
    closeFind(e);
    openFind(e);
    expect(runAction("edit.replaceOne", ctxOf(e))).toBe(false);
    showReplace(e, true);
    showReplace(e, false);
    expect(runAction("edit.replaceAll", ctxOf(e))).toBe(false);
    expect(e.state.doc.textContent).toBe("one two one");
  });

  it("runs with the row showing and matches present", () => {
    const e = make(doc(p(t("one two one"))));
    openFind(e, "one", true);
    setReplacement(e, "X");
    expect(runAction("edit.replaceOne", ctxOf(e))).toBe(true);
    expect(e.state.doc.textContent).toBe("X two one");
    expect(runAction("edit.replaceAll", ctxOf(e))).toBe(true);
    expect(e.state.doc.textContent).toBe("X two X");
    expect(runAction("edit.replaceAll", ctxOf(e))).toBe(false); // no matches left
  });
});

describe("replace all pending flag", () => {
  beforeEach(() => clearReplaceAllPending());
  it("is set by a Replace all, cleared by a document change or by clearing", () => {
    const e = make(doc(p(t("cat cat"))));
    expect(replaceAllPending(e)).toBe(false);
    setFind(e, { query: "cat" });
    replaceAll(e, "dog");
    expect(replaceAllPending(e)).toBe(true);
    clearReplaceAllPending();
    expect(replaceAllPending(e)).toBe(false);
    setFind(e, { query: "dog" });
    replaceAll(e, "cat");
    expect(replaceAllPending(e)).toBe(true);
    e.view.dispatch(e.state.tr.insertText("x", 1));
    expect(replaceAllPending(e)).toBe(false);
  });
  it("stays false when nothing matched", () => {
    const e = make(doc(p(t("cat"))));
    setFind(e, { query: "zzz" });
    replaceAll(e, "dog");
    expect(replaceAllPending(e)).toBe(false);
  });
  it("belongs to the editor it was made in, so another section's editor never sees it", () => {
    const a = make(doc(p(t("cat cat"))));
    const b = make(doc(p(t("bird"))));
    setFind(a, { query: "cat" });
    replaceAll(a, "dog");
    expect(replaceAllPending(a)).toBe(true);
    expect(replaceAllPending(b)).toBe(false);
    expect(replaceAllPending(null)).toBe(false);
  });
});
