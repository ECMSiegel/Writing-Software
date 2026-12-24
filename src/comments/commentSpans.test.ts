import { describe, expect, it } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { createCommentAnchor } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import type { Annotation, CommentAnchor } from "../model";
import { commentSpansFor } from "./commentSpans";

// C5: where each comment is, in every live editor. Pure: nothing it reads is
// changed, and nothing outside this file and its test imports it yet.

const schema = getSchema(documentExtensions());
const ENTRY = "e1";
const OTHER = "e2";
const STAMP = "2026-12-23T12:00:00.000Z";
const REV = 4;

const text = (value: string): JSONContent => ({ type: "text", text: value });
const para = (value: string): JSONContent => ({
  type: "paragraph",
  ...(value ? { content: [text(value)] } : {}),
});
const docOf = (...content: JSONContent[]): ProseMirrorNode =>
  schema.nodeFromJSON({ type: "doc", content });

/** Where `words` first stand in the document. */
function at(doc: ProseMirrorNode, words: string): number {
  let place = -1;
  doc.descendants((n, pos) => {
    if (place < 0 && n.isText && n.text!.includes(words))
      place = pos + n.text!.indexOf(words);
  });
  if (place < 0) throw new Error(`no "${words}"`);
  return place;
}

const annotation = (
  id: string,
  quote: string,
  anchor: CommentAnchor | null | undefined,
  entryId = ENTRY,
): Annotation => ({
  id,
  entryId,
  quote,
  text: "Check",
  resolved: false,
  createdAt: STAMP,
  kind: "comment",
  ...(anchor ? { anchor } : {}),
});

const lostAnchor = (from: number, entryRevision = REV): CommentAnchor => ({
  version: 1,
  from,
  to: from,
  entryRevision,
  prefix: "am",
  suffix: "us",
  status: "detached",
  lost: true,
});

const page = () => docOf(para("Alpha bravo charlie."), para("Delta echo foxtrot."));

describe("commentSpansFor", () => {
  it("gives the three states: attached on its range, lost at its spot, section at zero", () => {
    const doc = page();
    const from = at(doc, "bravo");
    const to = from + "bravo".length;
    const annotations = [
      annotation("a", "bravo", createCommentAnchor(doc, from, to, REV)),
      annotation("b", "bravo", lostAnchor(from)),
      annotation("c", "", undefined),
    ];
    expect(commentSpansFor(annotations, ENTRY, doc, REV)).toEqual([
      { id: "a", from, to, state: "attached" },
      { id: "b", from, to: from, state: "lost" },
      { id: "c", from: 0, to: 0, state: "section" },
    ]);
  });

  it("an ambiguous anchor and a stale stamp are lost at their own place", () => {
    const doc = page();
    const from = at(doc, "echo");
    const to = from + "echo".length;
    const ambiguous: CommentAnchor = {
      version: 1, from, to, entryRevision: REV, prefix: "", suffix: "", status: "ambiguous",
    };
    // A stamp one behind: everything else about it still resolves.
    const stale = createCommentAnchor(doc, from, to, REV - 1)!;
    const annotations = [annotation("amb", "echo", ambiguous), annotation("old", "echo", stale)];
    expect(commentSpansFor(annotations, ENTRY, doc, REV)).toEqual([
      { id: "amb", from, to: from, state: "lost" },
      { id: "old", from, to: from, state: "lost" },
    ]);
  });

  it("an attached anchor whose words no longer stand there is lost", () => {
    const before = docOf(para("Alpha bravo charlie."));
    const anchor = createCommentAnchor(before, at(before, "bravo"), at(before, "bravo") + 5, REV)!;
    const after = docOf(para("Alpha xxavo charlie."));
    expect(commentSpansFor([annotation("a", "bravo", anchor)], ENTRY, after, REV)).toEqual([
      { id: "a", from: anchor.from, to: anchor.from, state: "lost" },
    ]);
  });

  it("leaves a comment of another section out", () => {
    const doc = page();
    const from = at(doc, "bravo");
    const anchor = createCommentAnchor(doc, from, from + 5, REV)!;
    const annotations = [
      annotation("mine", "bravo", anchor),
      annotation("yours", "bravo", { ...anchor }, OTHER),
    ];
    expect(commentSpansFor(annotations, ENTRY, doc, REV)).toEqual([
      { id: "mine", from, to: from + 5, state: "attached" },
    ]);
    expect(commentSpansFor(annotations, OTHER, doc, REV)).toEqual([
      { id: "yours", from, to: from + 5, state: "attached" },
    ]);
  });

  it("sorts attached spans by place, then keeps the lost and section ones in the list's order", () => {
    const doc = page();
    const bravo = at(doc, "bravo");
    const delta = at(doc, "Delta");
    const echo = at(doc, "echo");
    const annotations = [
      annotation("lost", "bravo", lostAnchor(bravo)),
      annotation("whole", "", undefined),
      annotation("later", "echo", createCommentAnchor(doc, echo, echo + 4, REV)),
      annotation("earlier", "Delta", createCommentAnchor(doc, delta, delta + 5, REV)),
    ];
    expect(commentSpansFor(annotations, ENTRY, doc, REV).map((s) => s.id)).toEqual([
      "earlier",
      "later",
      "lost",
      "whole",
    ]);
  });

  it("keeps the list's order for two comments on the same words", () => {
    const doc = page();
    const from = at(doc, "bravo");
    const anchor = createCommentAnchor(doc, from, from + 5, REV)!;
    const annotations = [
      annotation("second", "bravo", anchor),
      annotation("first", "bravo", { ...anchor }),
    ];
    expect(commentSpansFor(annotations, ENTRY, doc, REV).map((s) => s.id)).toEqual([
      "second",
      "first",
    ]);
  });

  it("clamps a lost comment's place into the document", () => {
    const doc = docOf(para("Alpha bravo charlie."));
    expect(commentSpansFor([annotation("far", "bravo", lostAnchor(999))], ENTRY, doc, REV)).toEqual([
      { id: "far", from: doc.content.size, to: doc.content.size, state: "lost" },
    ]);
  });

  it("an empty document: a lost comment is clamped to it and a section comment stands at zero", () => {
    const doc = docOf(para(""));
    const annotations = [annotation("lost", "words", lostAnchor(40)), annotation("whole", "", undefined)];
    expect(commentSpansFor(annotations, ENTRY, doc, REV)).toEqual([
      { id: "lost", from: doc.content.size, to: doc.content.size, state: "lost" },
      { id: "whole", from: 0, to: 0, state: "section" },
    ]);
  });

  it("undefined annotations give an empty list", () => {
    expect(commentSpansFor(undefined, ENTRY, docOf(para("Alpha")), REV)).toEqual([]);
  });

  it("a comment with words but no anchor is lost at the start", () => {
    const doc = page();
    expect(commentSpansFor([annotation("a", "bravo", undefined)], ENTRY, doc, REV)).toEqual([
      { id: "a", from: 0, to: 0, state: "lost" },
    ]);
  });

  it("changes no input object", () => {
    const doc = page();
    const from = at(doc, "bravo");
    const annotations = [
      annotation("a", "bravo", createCommentAnchor(doc, from, from + 5, REV)),
      annotation("b", "bravo", lostAnchor(from)),
      annotation("c", "", undefined),
      annotation("d", "bravo", createCommentAnchor(doc, from, from + 5, REV), OTHER),
    ];
    const before = structuredClone(annotations);
    commentSpansFor(annotations, ENTRY, doc, REV);
    expect(annotations).toEqual(before);
  });
});
