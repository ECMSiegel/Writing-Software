import { describe, expect, it } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { Annotation, Entry, Project } from "../model";
import { entry, newProject, textOf, validateProject } from "../model";
import { vi } from "vitest";
import { getAction } from "../actions/registry";
import { createCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { posOf } from "../test/posOf";
import { mergeEntries, splitEntry } from "./splitMerge";

const schema = getSchema(documentExtensions());
const stamp = "2026-12-01T12:00:00.000Z";
const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const image = (id: string): JSONContent => ({
  type: "image",
  attrs: { assetId: "a".repeat(64), alt: `Image ${id}`, title: null, width: null, height: null },
});
const table = (text: string): JSONContent => ({
  type: "table",
  content: [
    {
      type: "tableRow",
      content: [
        {
          type: "tableCell",
          content: [paragraph(text)],
        },
      ],
    },
  ],
});

function rangeOf(docJson: JSONContent, value: string) {
  const doc = schema.nodeFromJSON(docJson);
  const from = posOf(doc, value);
  return { doc, from, to: from + value.length };
}

function comment(docJson: JSONContent, id: string, entryId: string, quote: string, revision = 4): Annotation {
  const { doc, from, to } = rangeOf(docJson, quote);
  const anchor = createCommentAnchor(doc, from, to, revision);
  if (!anchor) throw new Error("Could not anchor test comment");
  return {
    id,
    entryId,
    quote,
    text: `Comment ${id}`,
    resolved: false,
    createdAt: stamp,
    kind: "comment",
    anchor,
  };
}

function splitFixture(): Project {
  const p = newProject("Split and merge");
  const original = p.entries[0];
  original.group = "drafts";
  original.contentRevision = 4;
  original.content = {
    type: "doc",
    content: [
      paragraph("left passage"),
      image("image-left"),
      table("left table"),
      {
        type: "paragraph",
        content: [
          { type: "text", text: "alpha omega" },
          { type: "footnoteReference", attrs: { id: "footnote-right" } },
        ],
      },
      image("image-right"),
      table("right table"),
      paragraph("right passage"),
    ],
  };
  p.groups = [{ id: "drafts", title: "Drafts" }];
  p.annotations = [
    comment(original.content, "left", original.id, "left passage"),
    comment(original.content, "right", original.id, "right passage"),
    comment(original.content, "crossing", original.id, "alpha omega"),
  ];
  return p;
}

// A split after the last word leaves the first section's text as it was, so its revision must stay too.
describe("a split at the very end of a section", () => {
  it("stamps the first section's comments so the next letter keeps them", () => {
    const project = splitFixture();
    const section = project.entries[0];
    section.content = { type: "doc", content: [paragraph("Say Echo now.")] };
    project.annotations = [comment(section.content, "c", section.id, "Echo")];

    const split = splitEntry(project, section.id, schema.nodeFromJSON(section.content).content.size - 1, "Second");
    expect(split.entries[0].contentRevision).toBe(4);
    const saved = withCommentRevisions(project, split);
    const doc = schema.nodeFromJSON(saved.entries[0].content);
    const transaction = EditorState.create({ doc }).tr.insertText("z", 1);
    const typed = withCommentRevisions(saved, {
      ...saved,
      entries: saved.entries.map((item) => item.id === section.id ? { ...item, content: transaction.doc.toJSON() } : item),
    }, { entryId: section.id, transaction });

    expect(typed.annotations![0].anchor).toMatchObject({ status: "attached", from: 6, to: 10, entryRevision: 5 });
  });
});

describe("split and merge manuscript sections", () => {
  it("splits at a cursor and carries rich content, footnotes, group, and comment anchors with each side", () => {
    const p = splitFixture();
    const original = p.entries[0];
    const { from } = rangeOf(original.content, "alpha omega");
    const splitAt = from + "alpha ".length;

    const next = splitEntry(p, original.id, splitAt, "New section");
    const secondId = next.order[next.order.indexOf(original.id) + 1];
    const first = next.entries.find((item) => item.id === original.id)!;
    const second = next.entries.find((item) => item.id === secondId)!;
    const left = schema.nodeFromJSON(first.content);
    const right = schema.nodeFromJSON(second.content);

    expect(next).not.toBe(p);
    expect(second.kind).toBe("section");
    expect(second.title).toBe("New section");
    expect(second.group).toBe("drafts");
    expect(textOf(first.content)).toContain("alpha");
    expect(textOf(first.content)).not.toContain("omega");
    expect(textOf(second.content)).toContain("omega");
    expect(first.content.content?.some((node) => node.type === "image")).toBe(true);
    expect(second.content.content?.some((node) => node.type === "image")).toBe(true);
    expect(first.content.content?.some((node) => node.type === "table")).toBe(true);
    expect(second.content.content?.some((node) => node.type === "table")).toBe(true);
    expect(JSON.stringify(second.content)).toContain("footnote-right");

    const leftComment = next.annotations!.find((item) => item.id === "left")!;
    const rightComment = next.annotations!.find((item) => item.id === "right")!;
    const crossing = next.annotations!.find((item) => item.id === "crossing")!;
    expect(leftComment.entryId).toBe(original.id);
    expect(rightComment.entryId).toBe(second.id);
    expect(resolveCommentAnchor(leftComment, left)).toBeTruthy();
    expect(resolveCommentAnchor(rightComment, right)).toBeTruthy();
    // A comment crossing the cut is kept (never dropped), stays with the first half, and is detached.
    expect(crossing.entryId).toBe(original.id);
    expect(crossing.quote).toBe("alpha omega");
    expect(crossing.anchor?.status).toBe("detached");
  });

  it("merges only the next section, appending rich content and shifting its comment anchors", () => {
    const p = newProject("Merge");
    const first = p.entries[0];
    first.group = "drafts";
    first.contentRevision = 2;
    first.content = { type: "doc", content: [paragraph("first passage"), image("image-1"), table("first table")] };
    const second = entry("section", "Second");
    second.group = "drafts";
    second.contentRevision = 3;
    second.content = { type: "doc", content: [paragraph("second passage"), image("image-2"), table("second table")] };
    p.entries.push(second);
    p.order.push(second.id);
    p.groups = [{ id: "drafts", title: "Drafts" }];
    p.annotations = [
      comment(first.content, "first-comment", first.id, "first passage", 2),
      comment(second.content, "second-comment", second.id, "second passage", 3),
    ];

    const next = mergeEntries(p, first.id, second.id);
    const merged = next.entries.find((item) => item.id === first.id)!;
    const mergedDoc = schema.nodeFromJSON(merged.content);
    const carried = next.annotations!.find((item) => item.id === "second-comment")!;

    expect(next.order).toEqual([first.id]);
    expect(next.entries.map((item) => item.id)).toEqual([first.id]);
    expect(merged.content.content?.filter((node) => node.type === "image")).toHaveLength(2);
    expect(merged.content.content?.filter((node) => node.type === "table")).toHaveLength(2);
    expect(textOf(merged.content)).toContain("first passage");
    expect(textOf(merged.content)).toContain("second passage");
    expect(carried.entryId).toBe(first.id);
    expect(resolveCommentAnchor(carried, mergedDoc)).toBeTruthy();
  });

  describe("merge keeps what the second section carried", () => {
    const pair = (a: Partial<Project["entries"][number]>, b: Partial<Project["entries"][number]>) => {
      const p = newProject("Fields");
      const first = Object.assign(p.entries[0], a);
      const second = Object.assign(entry("section", "Second"), b);
      p.entries.push(second);
      p.order.push(second.id);
      return { p, first, second };
    };
    const merged = (p: Project, firstId: string, secondId: string) =>
      mergeEntries(p, firstId, secondId).entries.find((e) => e.id === firstId)!;

    it("joins both synopses with a blank line, and uses the one that exists", () => {
      let { p, first, second } = pair({ synopsis: "About the first." }, { synopsis: "About the second." });
      expect(merged(p, first.id, second.id).synopsis).toBe("About the first.\n\nAbout the second.");
      ({ p, first, second } = pair({}, { synopsis: "Only the second." }));
      expect(merged(p, first.id, second.id).synopsis).toBe("Only the second.");
      ({ p, first, second } = pair({ synopsis: "Only the first." }, { synopsis: "" }));
      expect(merged(p, first.id, second.id).synopsis).toBe("Only the first.");
      ({ p, first, second } = pair({}, {}));
      expect("synopsis" in merged(p, first.id, second.id)).toBe(false);
    });

    it("combines tags, first section's order first, no duplicates", () => {
      const { p, first, second } = pair({ tags: ["a", "b"] }, { tags: ["b", "c"] });
      expect(merged(p, first.id, second.id).tags).toEqual(["a", "b", "c"]);
      const only = pair({}, { tags: ["x"] });
      expect(merged(only.p, only.first.id, only.second.id).tags).toEqual(["x"]);
    });

    it("keeps the first draft status and joins the uses of both", () => {
      const use = (sectionId: string) => ({ projectId: "p", sectionId, date: stamp });
      const { p, first, second } = pair(
        { draftStatus: "revised", uses: [use("s1")] },
        { draftStatus: "notes", uses: [use("s1"), use("s2")] },
      );
      const out = merged(p, first.id, second.id);
      expect(out.draftStatus).toBe("revised");
      expect(out.uses).toEqual([use("s1"), use("s2")]);
    });

    it("leaves the project it was given untouched, so Undo (which restores it) brings both sections back exactly", () => {
      const { p, first, second } = pair(
        { synopsis: "One", tags: ["a"], draftStatus: "draft" },
        { synopsis: "Two", tags: ["b"], draftStatus: "notes" },
      );
      const before = structuredClone(p);
      mergeEntries(p, first.id, second.id);
      expect(p).toEqual(before);
    });
  });

  it("keeps pre-rebased comment anchors attached through the project mutation boundary", () => {
    const p = splitFixture();
    const original = p.entries[0];
    const { from } = rangeOf(original.content, "alpha omega");
    const split = splitEntry(p, original.id, from + "alpha ".length, "New section");
    const next = withCommentRevisions(p, split);
    const left = schema.nodeFromJSON(next.entries.find((item) => item.id === original.id)!.content);
    const rightId = next.order[next.order.indexOf(original.id) + 1];
    const right = schema.nodeFromJSON(next.entries.find((item) => item.id === rightId)!.content);
    expect(resolveCommentAnchor(next.annotations!.find((item) => item.id === "left")!, left)).toBeTruthy();
    expect(resolveCommentAnchor(next.annotations!.find((item) => item.id === "right")!, right)).toBeTruthy();
  });

  it("keeps shifted merge comments attached through the project mutation boundary", () => {
    const p = newProject("Merge anchors");
    const first = p.entries[0];
    first.content = { type: "doc", content: [paragraph("first passage")] };
    const second = entry("section", "Second");
    second.content = { type: "doc", content: [paragraph("second passage")] };
    p.entries.push(second);
    p.order.push(second.id);
    p.annotations = [
      comment(first.content, "first", first.id, "first passage", 0),
      comment(second.content, "second", second.id, "second passage", 0),
    ];
    const merged = withCommentRevisions(p, mergeEntries(p, first.id, second.id));
    const doc = schema.nodeFromJSON(merged.entries[0].content);
    expect(resolveCommentAnchor(merged.annotations!.find((item) => item.id === "first")!, doc)).toBeTruthy();
    expect(resolveCommentAnchor(merged.annotations!.find((item) => item.id === "second")!, doc)).toBeTruthy();
  });

  it("refuses to merge across a gap or between different top-level sections", () => {
    const p = newProject("Separated");
    const first = p.entries[0];
    const middle = entry("section", "Middle");
    const last = entry("section", "Last");
    p.entries.push(middle, last);
    p.order.push(middle.id, last.id);
    expect(() => mergeEntries(p, first.id, last.id)).toThrow(/next section/i);

    p.order = [first.id, middle.id];
    p.groups = [{ id: "drafts", title: "Drafts" }];
    middle.group = "drafts";
    expect(() => mergeEntries(p, first.id, middle.id)).toThrow(/same top-level section/i);
  });

  it("after a merge, fragments that remember the removed section point at the merged section", () => {
    const p = newProject("Remap");
    const first = p.entries[0];
    first.content = { type: "doc", content: [paragraph("Alpha ")] };
    const second = entry("section", "Second");
    second.content = { type: "doc", content: [paragraph("beta")] };
    p.entries.push(second);
    p.order.push(second.id);
    const fragment = entry("fragment", "Remembered");
    fragment.origin = {
      sectionId: second.id,
      sectionTitle: "Second",
      from: 2,
      to: 6,
      context: "beta",
      removedAt: stamp,
    };
    fragment.uses = [
      { projectId: p.id, sectionId: second.id, date: stamp },
      { projectId: p.id, sectionId: first.id, date: stamp },
    ];
    p.entries.push(fragment);
    const shift = schema.nodeFromJSON(first.content).content.size;

    const merged = mergeEntries(p, first.id, second.id);
    validateProject(merged);
    const moved = merged.entries.find((item) => item.id === fragment.id)!;
    expect(moved.origin?.sectionId).toBe(first.id);
    expect(moved.origin?.from).toBe(2 + shift);
    expect(moved.origin?.to).toBe(6 + shift);
    expect(moved.uses).toEqual([{ projectId: p.id, sectionId: first.id, date: stamp }]);
    expect(JSON.stringify(merged)).not.toContain(second.id);
    // The input is untouched, so Undo brings the remembered section back.
    expect(p.entries.find((item) => item.id === fragment.id)!.origin?.sectionId).toBe(second.id);
  });

  it("a merge gives back every other entry as the very object it was: the save and the journal send what is another object", () => {
    const p = newProject("Untouched");
    const [first, second, third] = [p.entries[0], entry("section", "Second"), entry("section", "Third")];
    const [plain, elsewhere, came, went] = ["Plain", "Elsewhere", "Came from there", "Went there"].map((title) => entry("fragment", title));
    const from = (sectionId: string) => ({ sectionId, sectionTitle: "", from: 1, to: 2, context: "", removedAt: stamp });
    delete (plain as Partial<Entry>).origin;
    elsewhere.origin = from(third.id);
    elsewhere.uses = [{ projectId: p.id, sectionId: first.id, date: stamp }];
    came.origin = from(second.id);
    went.uses = [{ projectId: p.id, sectionId: second.id, date: stamp }];
    p.entries.push(second, third, plain, elsewhere, came, went);
    p.order.push(second.id, third.id);

    const merged = mergeEntries(p, first.id, second.id);
    const others = merged.entries.filter((item) => !p.entries.includes(item)).map((item) => item.title);
    expect(others).toEqual([first.title, "Came from there", "Went there"]);
  });
});

describe("split and merge actions refuse when the active section changed during the snapshot", () => {
  function fixture() {
    const p = newProject("Guard");
    const first = p.entries[0];
    first.content = { type: "doc", content: [paragraph("Alpha beta")] };
    const second = entry("section", "Second");
    second.content = { type: "doc", content: [paragraph("gamma")] };
    p.entries.push(second);
    p.order.push(second.id);
    return { p, first, second };
  }

  function fakeContext(p: ReturnType<typeof fixture>["p"], onSnapshot: () => void) {
    const state = { mutate: vi.fn(), notify: vi.fn(), select: vi.fn() };
    let active = p.entries[0].id;
    const ctx = {
      get project() { return p; },
      get activeEntryId() { return active; },
      editor: { state: { selection: { from: 6, empty: true }, doc: { content: { size: 20 } } } },
      snapshot: vi.fn(async () => { onSnapshot(); }),
      mutate: state.mutate,
      notify: state.notify,
      select: state.select,
      setActive: (id: string) => { active = id; },
    };
    return { ctx, state };
  }

  it("section.split does nothing and says so when another section became active", async () => {
    const { p, first, second } = fixture();
    const { ctx, state } = fakeContext(p, () => ctx.setActive(second.id));
    await getAction("section.split")!.run(ctx as never, { id: first.id });
    expect(state.mutate).not.toHaveBeenCalled();
    expect(state.notify).toHaveBeenCalledWith(expect.stringMatching(/section/i));
  });

  it("section.mergeNext does nothing and says so when another section became active", async () => {
    const { p, first, second } = fixture();
    const { ctx, state } = fakeContext(p, () => ctx.setActive(second.id));
    await getAction("section.mergeNext")!.run(ctx as never, { id: first.id });
    expect(state.mutate).not.toHaveBeenCalled();
    expect(state.notify).toHaveBeenCalledWith(expect.stringMatching(/section/i));
  });
});
