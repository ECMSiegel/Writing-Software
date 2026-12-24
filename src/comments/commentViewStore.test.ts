import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { createCommentAnchor } from "../editor/commentAnchors";
import { recall } from "../editor/commentMemory";
import { documentExtensions } from "../editor/extensions";
import {
  beginDraft, carryDraft, clearForProject, draftAnchorIn, endDraft, getCommentView, selectComment, setCardsMode, setCommentView,
  setDraftPlace, setDraftText,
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

  it("another project clears the selection and the draft; the same project keeps the draft", () => {
    draftOn(docOf("Hello brave new world"));
    selectComment("c1");
    clearForProject(P);
    expect(getCommentView().draft).not.toBeNull();
    clearForProject("p2");
    expect(getCommentView().draft).toBeNull();
    expect(getCommentView().selectedId).toBeNull();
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
