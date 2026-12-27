import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { createCommentAnchor } from "../editor/commentAnchors";
import { recall } from "../editor/commentMemory";
import { documentExtensions } from "../editor/extensions";
import { newProject, type Annotation } from "../model";
import {
  beginDraft, carryDraft, clearForProject, draftAnchorIn, endDraft, getCommentView, selectComment, setCardsMode, setCommentView,
  hasTypedComment, keepAsItStands, setDraftPlace, setDraftText, setEdit, takenAway, typedCommentIn,
} from "./commentViewStore";

const schema = getSchema(documentExtensions());
const para = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const docOf = (...texts: string[]): ProseMirrorNode => schema.nodeFromJSON({ type: "doc", content: texts.map(para) });
const P = "p1";
const E = "e1";

/** A draft on "brave" in `doc`. */
function draftOn(doc: ProseMirrorNode, words = "brave") {
  const from = doc.textBetween(0, doc.content.size, "\n").indexOf(words) + 1;
  beginDraft({ projectId: P, entryId: E, quote: words, anchor: createCommentAnchor(doc, from, from + words.length, 0)! });
  return getCommentView().draft!;
}
const draft = () => getCommentView().draft!;

beforeEach(() => {
  endDraft();
  selectComment(null);
  setCommentView(false);
  setCardsMode("off");
  clearForProject(P);
});

describe("the comment view's draft", () => {
  it("typing before its words moves its anchor with them", () => {
    const doc = docOf("Hello brave new world");
    const before = draftOn(doc).anchor!;
    const tr = EditorState.create({ doc }).tr.insertText("ABC", 1);
    carryDraft(E, tr);
    expect(draft().anchor!.from).toBe(before.from + 3);
    expect(draftAnchorIn(draft(), tr.doc)).not.toBeNull();
  });

  it("the same transaction given twice moves it once", () => {
    const doc = docOf("Hello brave new world");
    const from = draftOn(doc).anchor!.from;
    const tr = EditorState.create({ doc }).tr.insertText("ABC", 1);
    carryDraft(E, tr);
    carryDraft(E, tr);
    expect(draft().anchor!.from).toBe(from + 3);
    expect(draftAnchorIn(draft(), tr.doc)).not.toBeNull(); // carried again it would be detached
  });

  it("another section's transaction changes nothing", () => {
    const doc = docOf("Hello brave new world");
    const was = draftOn(doc);
    carryDraft("other", EditorState.create({ doc }).tr.insertText("ABC", 1));
    expect(draft()).toBe(was);
  });

  it("with its words deleted it is lost, also when the same words stand elsewhere", () => {
    const doc = docOf("brave and brave");
    const was = draftOn(doc);
    const tr = EditorState.create({ doc }).tr.delete(1, 6);
    carryDraft(E, tr);
    expect(tr.doc.textBetween(0, tr.doc.content.size)).toContain("brave");
    expect(draftAnchorIn(draft(), tr.doc)).toBeNull();
    expect(draft().text).toBe(was.text);
  });

  it("near the end of a section that ends in a list its words are still found", () => {
    // The editor keeps an empty last paragraph after a list that the saved words do not have.
    const list = { type: "bulletList", content: [{ type: "listItem", content: [para("Hello brave")] }] };
    const doc = schema.nodeFromJSON({ type: "doc", content: [list] });
    const held = schema.nodeFromJSON({ type: "doc", content: [list, { type: "paragraph" }] });
    beginDraft({ projectId: P, entryId: E, quote: "brave", anchor: createCommentAnchor(doc, 9, 14, 0)! });
    expect(draft().anchor!.prefix).toBe("Hello ");
    expect(draftAnchorIn(draft(), held)).not.toBeNull();
  });

  it("a letter deleted and typed back brings its words back, kept under the draft's own key", () => {
    const doc = docOf("Hello brave new world");
    const d = draftOn(doc);
    const cut = EditorState.create({ doc }).tr.delete(11, 12); // the "e"
    carryDraft(E, cut);
    expect(recall("draft:" + P, E, d.id)).toBeDefined();
    expect(recall(P, E, d.id)).toBeUndefined();
    const back = EditorState.create({ doc: cut.doc }).tr.insertText("e", 11);
    carryDraft(E, back);
    expect(draftAnchorIn(draft(), back.doc)).not.toBeNull();
    endDraft();
    expect(recall("draft:" + P, E, d.id)).toBeUndefined();
  });

  it("its text survives a change of cards mode and turning the view off; setDraftPlace keeps it too", () => {
    const doc = docOf("Hello brave new world");
    draftOn(doc);
    setDraftText("Check this.");
    setCardsMode("slim");
    setCommentView(true);
    setCommentView(false);
    setDraftPlace({ entryId: E, quote: "world", anchor: createCommentAnchor(doc, 17, 22, 0)! });
    expect(draft().text).toBe("Check this.");
    expect(draft().quote).toBe("world");
  });

  it("what is typed in a saved comment stays until it is saved or cancelled; opened and not typed in, it is null", () => {
    setEdit("c1", "one");
    setEdit("c2", "two");
    setEdit("c3", null);
    setCardsMode("slim");
    setEdit("c1", undefined);
    clearForProject(P);
    expect(getCommentView().edits).toEqual({ c2: "two", c3: null });
    setEdit("c2", undefined);
    setEdit("c3", undefined);
  });

  it("another project clears the selection; what is typed waits for its own project, words and all", () => {
    const doc = docOf("Hello brave new world");
    draftOn(doc);
    setDraftText("Check this.");
    setEdit("c1", "one");
    selectComment("c1");
    clearForProject(P);
    expect(getCommentView().draft).not.toBeNull();
    expect(getCommentView().selectedId).toBe("c1");
    clearForProject("p2");
    expect(getCommentView()).toMatchObject({ draft: null, selectedId: null, edits: {} });
    setEdit("c1", "the same id in a copy of the project");
    clearForProject(P);
    expect(getCommentView()).toMatchObject({ draft: { text: "Check this." }, selectedId: null, edits: { c1: "one" } });
    expect(draftAnchorIn(draft(), doc)).not.toBeNull();
    clearForProject("p2");
    expect(getCommentView().edits).toEqual({ c1: "the same id in a copy of the project" });
    setEdit("c1", undefined);
    clearForProject(P);
    setEdit("c1", undefined);
  });
});

describe("window.__commentView", () => {
  const made = async (flag: boolean) => {
    vi.resetModules();
    vi.stubGlobal("window", flag ? { __COMMENT_VIEW_TEST__: true } : {});
    await import("./commentViewStore");
    const handle = (window as { __commentView?: unknown }).__commentView;
    vi.unstubAllGlobals();
    return handle;
  };

  it("is made only when the page set __COMMENT_VIEW_TEST__ before it loaded", async () => {
    expect(await made(true)).toBeDefined();
    expect(await made(false)).toBeUndefined();
  });
});

describe("what a page that goes away would lose", () => {
  const leftBehind = () => {
    endDraft();
    for (const id of Object.keys(getCommentView().edits)) setEdit(id, undefined);
  };
  /** What is stored: the projects by id, each with its comments' words by id. */
  const typed = (kept: Record<string, Record<string, string>>) => typedCommentIn(async (id) => kept[id]
    ? { ...newProject(id.toUpperCase()), annotations: Object.entries(kept[id]).map(([id, text]) => ({ id, text }) as Annotation) }
    : null);

  it("is nothing for a draft with no words, or a comment opened for Edit and not typed in, or put back as it was", async () => {
    draftOn(docOf("Hello brave new world"));
    setDraftText("  ");
    setEdit("c1", null);
    expect(await typed({ [P]: { c1: "said" } })).toBeUndefined();
    setEdit("c1", "said");
    expect(await typed({ [P]: { c1: "said" } })).toBeUndefined();
    leftBehind();
  });

  it("is the words of a draft or of an open edit, in a project that is not on screen too: its title is told", async () => {
    const kept = { [P]: { c1: "said" } };
    draftOn(docOf("Hello brave new world"));
    setDraftText("half");
    expect(await typed(kept)).toBe(P.toUpperCase());
    endDraft();
    setEdit("c1", "half");
    expect(await typed(kept)).toBe(P.toUpperCase());
    clearForProject("p2");
    expect(await typed(kept)).toBe(P.toUpperCase());
    // Back again and closed: what was kept while it was away no longer counts.
    clearForProject(P);
    leftBehind();
    expect(await typed(kept)).toBeUndefined();
  });

  it("is known at once, on screen or not, for a page that is just being left", () => {
    expect(hasTypedComment()).toBe(false);
    draftOn(docOf("Hello brave new world"));
    setDraftText("  ");
    setEdit("c1", null);
    expect(hasTypedComment()).toBe(false);
    setDraftText("half");
    expect(hasTypedComment()).toBe(true);
    clearForProject("p2");
    expect(hasTypedComment()).toBe(true);
    clearForProject(P);
    endDraft();
    setEdit("c1", "half");
    expect(hasTypedComment()).toBe(true);
    leftBehind();
    expect(hasTypedComment()).toBe(false);
  });

  it("is not there for a comment whose id is a name every object has", async () => {
    // One card holds the text it had, so the cards are looked through; the others are not open.
    setEdit("c1", "said");
    expect(await typed({ [P]: { c1: "said", constructor: "said", toString: "said" } })).toBeUndefined();
    leftBehind();
  });

  it("is the words of an open edit whose comment a restore or an Undo took away, until they are saved or cancelled", async () => {
    const said = [{ id: "c9", text: "said" } as Annotation];
    clearForProject(P);
    setEdit("c9", "said, and more");
    keepAsItStands(P, said); // as the cards do while it is open
    expect(takenAway(P, said)).toEqual([]);
    expect(takenAway(P, [])).toEqual(said);
    expect(await typed({ [P]: {} })).toBe(P.toUpperCase());
    clearForProject("p2"); // and while its project is not on screen
    expect(await typed({ [P]: {} })).toBe(P.toUpperCase());
    expect(takenAway("p2", [])).toEqual([]);
    clearForProject(P);
    setEdit("c9", "said"); // typed back: its card stays while it is open, and nothing would be lost
    expect(takenAway(P, [])).toEqual(said);
    expect(await typed({ [P]: {} })).toBeUndefined();
    leftBehind();
    expect(takenAway(P, [])).toEqual([]);
  });

  it("is nothing once the comment is gone, or the project, on screen or not", async () => {
    draftOn(docOf("Hello brave new world"));
    setDraftText("half");
    setEdit("c1", "half");
    for (const shown of [P, "p2"]) {
      clearForProject(shown);
      expect(await typed({})).toBeUndefined();
    }
    clearForProject(P);
    endDraft();
    expect(await typed({ [P]: { c2: "another" } })).toBeUndefined();
    leftBehind();
  });
});
