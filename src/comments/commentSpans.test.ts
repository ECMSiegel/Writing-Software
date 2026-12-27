import { describe, expect, it } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { createCommentAnchor } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import type { Annotation, CommentAnchor } from "../model";
import { posOf as at } from "../test/posOf";
import { commentSpansFor } from "./commentSpans";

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
  it("gives an attached comment its range and leaves out a lost and a section one", () => {
    const doc = page();
    const from = at(doc, "bravo");
    const to = from + "bravo".length;
    const annotations = [
      annotation("a", "bravo", createCommentAnchor(doc, from, to, REV)),
      annotation("b", "bravo", lostAnchor(from)),
      annotation("c", "", undefined),
    ];
    expect(commentSpansFor(annotations, ENTRY, doc, REV)).toEqual([{ id: "a", from, to }]);
  });

  it("an ambiguous anchor, a stale stamp and words with no anchor give nothing", () => {
    const doc = page();
    const from = at(doc, "echo");
    const to = from + "echo".length;
    const ambiguous: CommentAnchor = {
      version: 1, from, to, entryRevision: REV, prefix: "", suffix: "", status: "ambiguous",
    };
    // A stamp one behind: everything else about it still resolves.
    const stale = createCommentAnchor(doc, from, to, REV - 1)!;
    const annotations = [annotation("amb", "echo", ambiguous), annotation("old", "echo", stale), annotation("bare", "echo", undefined)];
    expect(commentSpansFor(annotations, ENTRY, doc, REV)).toEqual([]);
  });

  it("an attached anchor whose words no longer stand there gives nothing", () => {
    const before = docOf(para("Alpha bravo charlie."));
    const anchor = createCommentAnchor(before, at(before, "bravo"), at(before, "bravo") + 5, REV)!;
    const after = docOf(para("Alpha xxavo charlie."));
    expect(commentSpansFor([annotation("a", "bravo", anchor)], ENTRY, after, REV)).toEqual([]);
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
      { id: "mine", from, to: from + 5 },
    ]);
    expect(commentSpansFor(annotations, OTHER, doc, REV)).toEqual([
      { id: "yours", from, to: from + 5 },
    ]);
  });

  it("sorts the spans by place", () => {
    const doc = page();
    const delta = at(doc, "Delta");
    const echo = at(doc, "echo");
    const annotations = [
      annotation("later", "echo", createCommentAnchor(doc, echo, echo + 4, REV)),
      annotation("earlier", "Delta", createCommentAnchor(doc, delta, delta + 5, REV)),
    ];
    expect(commentSpansFor(annotations, ENTRY, doc, REV).map((s) => s.id)).toEqual([
      "earlier",
      "later",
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

  it("undefined annotations give an empty list", () => {
    expect(commentSpansFor(undefined, ENTRY, docOf(para("Alpha")), REV)).toEqual([]);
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
