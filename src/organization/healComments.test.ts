import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { createCommentAnchor } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import type { Annotation, CommentAnchor, Project } from "../model";
import { healComments } from "./healComments";

const schema = getSchema(documentExtensions());
const STAMP = "2026-12-23T12:00:00.000Z";
const docOf = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const WORDS = "Say Echo now.";
const anchorOf = (words: string, from: number, to: number, revision: number) => createCommentAnchor(schema.nodeFromJSON(docOf(words)), from, to, revision)!;

function project(anchor: Partial<CommentAnchor> | undefined, words = WORDS, quote = "Echo"): Project {
  const annotation: Annotation = {
    id: "c", entryId: "s", quote, text: "Check", resolved: false, createdAt: STAMP, kind: "comment",
    ...(anchor ? { anchor: { ...anchorOf(WORDS, 5, 9, 4), ...anchor } } : {}),
  };
  return {
    id: "p", title: "C2", createdAt: STAMP, updatedAt: STAMP, revision: 7, order: ["s"],
    entries: [{ id: "s", kind: "section", title: "One", content: docOf(words), contentRevision: 4, text: words, updatedAt: STAMP, origin: null }],
    annotations: [annotation],
  } as Project;
}
const lost = (entryRevision = 4): Partial<CommentAnchor> => ({ from: 5, to: 5, entryRevision, status: "detached", lost: true });
const healed = (p: Project) => healComments(p).annotations![0];

describe("C2: healComments", () => {
  it("restamps a comment whose words, range and context still match", () => {
    for (const stale of [3, 5]) {
      const before = project({ entryRevision: stale });
      const after = healComments(before);
      expect(after.annotations![0].anchor).toEqual(anchorOf(WORDS, 5, 9, 4));
      expect(after.revision).toBe(7);
      expect(after.entries).toBe(before.entries);
      expect(healComments(after)).toBe(after);
    }
  });

  it("brings back a lost comment whose words stand at its spot with the same text around them", () => {
    const after = healComments(project(lost()));
    expect(after.annotations![0]).toMatchObject({ quote: "Echo", anchor: { from: 5, to: 9, status: "attached", entryRevision: 4 } });
    expect(after.annotations![0].anchor).not.toHaveProperty("lost");
    expect(healComments(after)).toBe(after);
  });

  it("changes nothing, and gives the same project back, when it cannot tell", () => {
    for (const p of [
      project({}),
      project(lost(3)), // nothing carried its spot
      project(lost(), "Say Else now."),
      project(lost(), "Say Echo then."),
      project(lost(), "Now, say Echo now."), // not at the spot
      project({ entryRevision: 3 }, "Say Else now."),
      project({ status: "detached" }),
      project({ status: "detached", entryRevision: 3 }),
      project({ status: "ambiguous", from: 0, to: 0 }),
      project(undefined),
      { ...project(lost()), annotations: undefined },
      { ...project(lost()), entries: [] },
    ])
      expect(healComments(p)).toBe(p);
  });

  it("never looks elsewhere in the section: two equal passages, one deleted", () => {
    const y = (n: number) => "y".repeat(n);
    const before = y(60) + "Echo" + y(120) + "Echo" + y(60);
    const after = y(60) + y(120) + "Echo" + y(60);
    const anchor = { ...anchorOf(before, 61, 65, 4), from: 61, to: 61, status: "detached" as const, lost: true as const };
    const p = project(anchor, after);
    expect(healComments(p)).toBe(p);
    expect(healed(project(anchor, before)).anchor).toMatchObject({ from: 61, to: 65, status: "attached" });
  });
});
