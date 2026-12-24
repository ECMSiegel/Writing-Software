import { describe, expect, it } from "vitest";
import type { Annotation, CommentAnchor, Entry, Project } from "../model";
import { commentCount, commentsInOrder, commentsOfDeletedSections, railOrder, resolvedCount, walkOrder } from "./commentOrder";

const STAMP = "2026-12-23T00:00:00.000Z";
const P = "11111111-1111-4111-8111-111111111111";

const entryOf = (id: string, kind: Entry["kind"] = "section"): Entry =>
  ({ id, kind, title: id, content: empty, text: "", updatedAt: STAMP, origin: null });
const empty = { type: "doc", content: [{ type: "paragraph" }] };

const anchor = (from: number, to: number, status: CommentAnchor["status"] = "attached", lost?: true): CommentAnchor =>
  ({ version: 1, from, to, entryRevision: 0, prefix: "", suffix: "", status, ...(lost ? { lost } : {}) });

const note = (id: string, entryId: string, quote = "words", extra: Partial<Annotation> = {}): Annotation =>
  ({ id, entryId, quote, text: `About ${id}`, resolved: false, createdAt: STAMP, kind: "comment", ...extra });

const projectOf = (entries: Entry[], order: string[], annotations?: Annotation[]): Project =>
  ({ id: P, title: "Order", createdAt: STAMP, updatedAt: STAMP, revision: 1, order, entries, annotations }) as Project;

/** Three sections (listed out of order in `entries`), one fragment, two deleted sections. */
function project() {
  const s1 = entryOf("s1");
  const s2 = entryOf("s2");
  const s3 = entryOf("s3");
  const f1 = entryOf("f1", "fragment");
  const d1 = entryOf("d1"); // a deleted section: it is in no entry list any more
  const d2 = entryOf("d2");
  const p = projectOf(
    [s2, f1, s1, s3], // entries in no particular order: the order of comments comes from p.order
    ["s1", "s2", "s3"],
    [
      note("late", "s2", "late words", { anchor: anchor(500, 511) }),
      note("gone", "s2", "gone words", { anchor: anchor(500, 500, "detached", true) }),
      note("first", "s1", "first words", { anchor: anchor(100, 111) }),
      note("ticked-s2", "s2", "ticked in s2", { anchor: anchor(10, 20), resolved: true }),
      note("frag", "f1", "fragment words", { anchor: anchor(7, 15) }),
      note("early", "s3", "early words", { anchor: anchor(30, 41) }),
      note("gone-too", "s3", "also gone", { anchor: anchor(9, 9, "detached", true) }),
      note("d-a", "d1", "deleted first"),
      note("d-b", "d2", "deleted second"),
      note("d-ticked", "d2", "deleted and ticked", { resolved: true }),
    ],
  );
  return { p, s1, s2, s3, f1, d1, d2 };
}

describe("comment order and counts", () => {
  it("commentsInOrder: project.order, then fragments, by place, lost ones last in their section, no deleted section", () => {
    const { p } = project();
    expect(commentsInOrder(p, false).map((a) => a.id)).toEqual(["first", "late", "gone", "early", "gone-too", "frag"]);
  });

  it("a ticked comment shows only when asked", () => {
    const { p } = project();
    expect(commentsInOrder(p, true).map((a) => a.id)).toContain("ticked-s2");
    expect(commentsInOrder(p, false).map((a) => a.id)).not.toContain("ticked-s2");
  });

  it("commentsOfDeletedSections lists both deleted sections' comments, ticked ones only when asked", () => {
    const { p } = project();
    expect(commentsOfDeletedSections(p, false).map((a) => a.id)).toEqual(["d-a", "d-b"]);
    expect(commentsOfDeletedSections(p, true).map((a) => a.id)).toEqual(["d-a", "d-b", "d-ticked"]);
  });

  it("walkOrder ends with every comment of both deleted sections", () => {
    const { p } = project();
    expect(walkOrder(p, false).map((a) => a.id)).toEqual([...commentsInOrder(p, false).map((a) => a.id), "d-a", "d-b"]);
  });

  it("railOrder ends with one deleted item holding the count", () => {
    const { p } = project();
    expect(railOrder(p, false).at(-1)).toEqual({ kind: "deleted", count: 2 });
    expect(railOrder(p, false)).toHaveLength(commentsInOrder(p, false).length + 1);
  });

  it("railOrder has no deleted item when no comment is from a deleted section", () => {
    const p = projectOf([entryOf("s1")], ["s1"], [note("only", "s1")]);
    expect(railOrder(p, false)).toEqual([{ kind: "comment", comment: p.annotations![0] }]);
  });

  it("commentCount counts unticked comments, deleted sections included; resolvedCount only the ticked", () => {
    const { p } = project();
    expect(commentCount(p)).toBe(8);
    expect(resolvedCount(p)).toBe(2);
  });
});
