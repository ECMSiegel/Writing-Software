import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import type { Entry, Project } from "../model";
import { findInProject, findRanges, replaceInContent, replaceInProject } from "./replaceAll";

const plain = { caseSensitive: false, wholeWord: false };
const para = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const txt = (text: string, marks?: JSONContent["marks"]): JSONContent =>
  marks ? { type: "text", text, marks } : { type: "text", text };
const doc = (...blocks: JSONContent[]): JSONContent => ({ type: "doc", content: blocks });

function entry(id: string, title: string, content: JSONContent): Entry {
  return {
    id, kind: "section", title, content, text: "", updatedAt: "2026-01-01T00:00:00.000Z",
    origin: null, contentRevision: 3,
  } as Entry;
}
function project(entries: Entry[]): Project {
  return {
    id: "p1", title: "Book", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    revision: 1, order: entries.map((e) => e.id), entries,
  } as Project;
}

describe("findRanges", () => {
  it("matches ignoring case by default and exactly with caseSensitive", () => {
    expect(findRanges("Cat cat CAT", "cat", plain)).toEqual([[0, 3], [4, 7], [8, 11]]);
    expect(findRanges("Cat cat CAT", "cat", { caseSensitive: true, wholeWord: false })).toEqual([[4, 7]]);
  });

  it("matches whole words only when asked", () => {
    expect(findRanges("cat concat cat.", "cat", { caseSensitive: false, wholeWord: true })).toEqual([[0, 3], [11, 14]]);
  });

  it("finds nothing for an empty query", () => {
    expect(findRanges("cat", "", plain)).toEqual([]);
  });
});

describe("find and replace agree with the bar", () => {
  it("replaces in a paragraph that holds a dotted capital I, and every match beside it", () => {
    const content = doc(para(txt("\u0130stanbul and Istanbul and istanbul")));
    const out = replaceInContent(content, "istanbul", "Rome", plain);
    expect(out.count).toBe(2);
    expect(out.content.content?.[0].content).toEqual([txt("\u0130stanbul and Rome and Rome")]);
  });

  it("whole word with a punctuation-edged query uses the bar's rule", () => {
    const content = doc(para(txt("a-foo b")));
    const out = replaceInContent(content, "-foo", "-bar", { caseSensitive: false, wholeWord: true });
    expect(out.count).toBe(1);
  });
});

describe("replaceInContent", () => {
  it("replaces in every paragraph and keeps the marks of the matched text", () => {
    const content = doc(
      para(txt("the "), txt("cat", [{ type: "bold" }]), txt(" sat")),
      para(txt("another cat")),
    );
    const out = replaceInContent(content, "cat", "hen", plain);
    expect(out.count).toBe(2);
    expect(out.content.content?.[0].content).toEqual([
      txt("the "),
      txt("hen", [{ type: "bold" }]),
      txt(" sat"),
    ]);
    expect(out.content.content?.[1].content).toEqual([txt("another hen")]);
  });

  it("keeps the marks of the first character when a match spans two marks", () => {
    const content = doc(para(txt("ca"), txt("t", [{ type: "italic" }])));
    const out = replaceInContent(content, "cat", "hen", plain);
    expect(out.count).toBe(1);
    expect(out.content.content?.[0].content).toEqual([txt("hen")]);
  });

  it("never matches or changes footnote references", () => {
    const ref = { type: "footnoteReference", attrs: { id: "fn1" } };
    const content = doc(para(txt("cat"), ref, txt("cat")));
    const out = replaceInContent(content, "cat", "dog", plain);
    expect(out.count).toBe(2);
    expect(out.content.content?.[0].content).toEqual([txt("dog"), ref, txt("dog")]);
  });

  it("deletes the match when the replacement is empty", () => {
    const out = replaceInContent(doc(para(txt("a cat b"))), "cat ", "", plain);
    expect(out.content.content?.[0].content).toEqual([txt("a b")]);
  });

  it("returns the same node and zero when nothing matches", () => {
    const content = doc(para(txt("dog")));
    const out = replaceInContent(content, "cat", "hen", plain);
    expect(out.count).toBe(0);
    expect(out.content).toBe(content);
  });
});

describe("findInProject", () => {
  it("lists only the entries with matches, with counts and a snippet", () => {
    const p = project([
      entry("a", "One", doc(para(txt("a cat and a cat")))),
      entry("b", "Two", doc(para(txt("a dog")))),
    ]);
    const hits = findInProject(p, "cat", plain);
    expect(hits).toHaveLength(1);
    expect(hits[0].entryId).toBe("a");
    expect(hits[0].count).toBe(2);
    expect(hits[0].snippets[0]).toContain("cat");
  });
});

describe("replaceInProject", () => {
  it("updates content, the stored plain text copy and the revision of changed entries only", () => {
    const untouched = entry("b", "Two", doc(para(txt("dog"))));
    const p = project([entry("a", "One", doc(para(txt("a cat"))))  , untouched]);
    const out = replaceInProject(p, "cat", "hen", plain);
    expect(out.replaced).toBe(1);
    const changed = out.project.entries[0];
    expect(changed.content).toEqual(doc(para(txt("a hen"))));
    expect(changed.text).toBe("a hen");
    expect(changed.contentRevision).toBe(4);
    expect(out.project.entries[1]).toBe(untouched);
  });

  it("leaves titles alone unless titles are included", () => {
    const p = project([entry("a", "Cat study", doc(para(txt("cat"))))]);
    expect(replaceInProject(p, "cat", "dog", plain).project.entries[0].title).toBe("Cat study");
    const withTitles = replaceInProject(p, "cat", "dog", { ...plain, titles: true });
    expect(withTitles.project.entries[0].title).toBe("dog study");
    expect(withTitles.replaced).toBe(2);
  });

  it("returns the same project when nothing matches", () => {
    const p = project([entry("a", "One", doc(para(txt("dog"))))]);
    const out = replaceInProject(p, "cat", "hen", plain);
    expect(out.replaced).toBe(0);
    expect(out.project).toBe(p);
  });
});
