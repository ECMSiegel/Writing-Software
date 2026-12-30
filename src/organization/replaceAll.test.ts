import { describe, expect, it, vi } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { newProject, validateProject, type Annotation, type Entry, type Project } from "../model";
import { documentExtensions } from "../editor/extensions";
import { posOf } from "../test/posOf";
import { createCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { countedWith, findFootnotesInProject, findInProject, findRanges, makeSnippet, replaceInContent, replaceInProject, type ReplaceOptions } from "./replaceAll";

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
  it("matches whole words only when asked", () => {
    expect(findRanges("cat concat cat.", "cat", { caseSensitive: false, wholeWord: true })).toEqual([[0, 3], [11, 14]]);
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

  it("replaces across bold, italic and an empty piece, in every place a match can start or end", () => {
    const bold = [{ type: "bold" }], italic = [{ type: "italic" }];
    const content = doc(para(txt("c"), txt("a", bold), txt("", bold), txt("t", italic), txt("cat", italic), txt("s c", bold), txt("at", [])));
    expect(replaceInContent(content, "cat", "hen", plain).content.content?.[0].content).toEqual([
      txt("hen"), txt("hen", italic), txt("s hen", bold),
    ]);
    expect(replaceInContent(content, "cat", "", plain).content.content?.[0].content).toEqual([txt("s ", bold)]);
  });

  it("compares formatting for each piece of text, not for each letter: a long paragraph is copied in pieces", () => {
    const words = "the quiet river carried every word we wrote ".repeat(200);
    const content = doc(para(txt(words), txt(words, [{ type: "italic" }])));
    const compared = vi.spyOn(JSON, "stringify");
    const out = replaceInContent(content, "river", "stream", plain);
    const times = compared.mock.calls.length;
    compared.mockRestore();
    expect(out.count).toBe(400);
    expect(times).toBeLessThan(10); // two for each letter before: about 32,000
    const changed = words.replaceAll("river", "stream");
    expect(out.content.content?.[0].content).toEqual([txt(changed), txt(changed, [{ type: "italic" }])]);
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

describe("snippets", () => {
  const sentence = "The signal announced that the Erie Canal would open";
  const at = sentence.indexOf("Erie");

  it("starts and ends on whole words and marks each cut with an ellipsis", () => {
    expect(makeSnippet(sentence, at, at + 4, 8)).toBe("…the Erie Canal…");
  });

  it("has no ellipsis on a side where the text simply ends", () => {
    expect(makeSnippet("a cat sat", 2, 5, 30)).toBe("a cat sat");
    expect(makeSnippet(sentence, at, at + 4, 30)).toBe(sentence);
  });

  it("keeps the text from the start for a match in the first 30 characters", () => {
    expect(makeSnippet(sentence, 4, 10, 30)).toBe("The signal announced that the Erie Canal…");
  });

  it("never moves past the match when the match sits inside one long word", () => {
    const word = "x".repeat(60) + "cat" + "y".repeat(60);
    expect(makeSnippet(word, 60, 63, 10)).toBe("…cat…");
  });

  it("findInProject: the count and the snippets come from the same text blocks, never from image alt text", () => {
    const image = { type: "image", attrs: { src: "x.png", alt: "a cat in a hat" } };
    const p = project([entry("a", "One", doc(para(image), para(txt("the cat sat"))))]);
    const [hit] = findInProject(p, "cat", plain);
    expect(hit.count).toBe(1);
    expect(hit.snippets).toEqual(["the cat sat"]);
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

  it.each([["nothing", ""], ["spaces", "  "], ["a character nobody sees", "\u200b"], ["a line control", "\u0085"]])(
    "a title that would be left with no letter to see stays and is not counted: %s", (_, replacement) => {
      const base = newProject("Book");
      const [first] = base.entries;
      const made = (title: string, words: string): Entry => ({ ...first, id: crypto.randomUUID(), title, content: doc(para(txt(words))) });
      const entries = [made("Draft", "a draft here"), made("Draft two", "none"), made("draft", "none")];
      const p: Project = { ...base, entries, order: entries.map((e) => e.id) };
      const out = replaceInProject(p, "draft", replacement, { ...plain, titles: true });
      expect(() => validateProject(out.project)).not.toThrow();
      expect(out.project.entries.map((e) => e.title)).toEqual(["Draft", replacement + " two", "draft"]);
      expect(out.project.entries[0].content).toEqual(doc(para(txt("a " + replacement + " here"))));
      expect(out.replaced).toBe(2);
      expect(out.project.entries[2]).toBe(entries[2]);
    });

  it("returns the same project when nothing matches", () => {
    const p = project([entry("a", "One", doc(para(txt("dog"))))]);
    const out = replaceInProject(p, "cat", "hen", plain);
    expect(out.replaced).toBe(0);
    expect(out.project).toBe(p);
  });
});

describe("countedWith: when the count can stay while the replacement is typed", () => {
  const schema = getSchema(documentExtensions());
  it("gives the replacement itself only when nothing of it can be seen or it is a word that was found", () => {
    const wholeWord = { caseSensitive: false, wholeWord: true };
    for (const [word, opts] of [["", plain], [" ", plain], ["\u200b", plain], ["cat", plain], ["CAT", plain], ["Cat", wholeWord]] as const)
      expect(countedWith("cat", word, opts)).toBe(word);
    for (const [word, opts] of [["d", plain], ["ca", plain], ["cats", plain], ["the cat", plain], ["CAT", { caseSensitive: true, wholeWord: false }]] as const)
      expect(countedWith("cat", word, opts)).toBeNull();
  });

  it("the counts are the same for every replacement it gives null for, with titles and comments that hang on what is typed", () => {
    // Titles and comments that are nothing but the word, and a section that already reads as typed.
    const made = (id: string, title: string, words: string) => entry(id, title, doc(para(txt(words))));
    const entries = [made("a", "cat", "The cat sat."), made("b", "Cat cat", "Cat"), made("c", "One", "nothing here")];
    const annotations = entries.slice(0, 2).map((e, i): Annotation => {
      const node = schema.nodeFromJSON(e.content), from = i ? 1 : 5;
      return { id: e.id, entryId: e.id, quote: node.textBetween(from, from + 3), text: "n", resolved: false, createdAt: "2026-01-01T00:00:00.000Z",
        kind: "comment", anchor: createCommentAnchor(node, from, from + 3, 3)! };
    });
    const p: Project = { ...project(entries), annotations };
    const counts = (word: string) => { const { replaced, hidden } = replaceInProject(p, "cat", word, { ...plain, titles: true }); return [replaced, hidden]; };
    for (const word of ["d", "dog", "dog ", "ca", "cats", "the cat", ".", "\u{1F600}"]) {
      expect(countedWith("cat", word, plain)).toBeNull();
      expect(counts(word)).toEqual([7, 2]);
    }
    // The ones it does not: each of these gives a count of its own.
    expect([counts(""), counts(" "), counts("\u200b"), counts("Cat")]).toEqual([[2, 0], [2, 0], [4, 2], [6, 1]]);
  });
});

describe("countedWith: sections that already read as typed", () => {
  const schema = getSchema(documentExtensions());
  // Titles, pages and comments that are the word itself in one case or another, and ones that hold more.
  const entries = ["River", "river", "River river", "a river runs", "(river)", "x X"].map((words, i) => entry(`e${i}`, words, doc(para(txt(words)))));
  const annotations = entries.flatMap((e): Annotation[] => {
    const words = e.title, node = schema.nodeFromJSON(e.content);
    const note: Annotation = { id: `${e.id}-loose`, entryId: e.id, quote: words, text: "n", resolved: false, createdAt: "2026-01-01T00:00:00.000Z", kind: "comment" };
    return [note, { ...note, id: `${e.id}-placed`, anchor: createCommentAnchor(node, 1, 1 + words.length, 3)! }];
  });
  const p: Project = { ...project(entries), annotations };
  const counts = (query: string, word: string, opts: ReplaceOptions) => { const { replaced, hidden } = replaceInProject(p, query, word, opts); return `${replaced}, ${hidden} hidden`; };

  it("'River' typed for 'river' counts again: the comment of a section that already says River is not counted", () => {
    expect([counts("river", "Rive", plain), counts("river", "River", plain), counts("river", "Rivers", plain)]).toEqual(["18, 12 hidden", "17, 11 hidden", "18, 12 hidden"]);
    expect([countedWith("river", "Rive", plain), countedWith("river", "River", plain), countedWith("river", "Rivers", plain)]).toEqual([null, "River", null]);
  });

  it("every replacement the count is kept for gives one and the same count", () => {
    const typed = ["", " ", "\u00a0", "\u200b", "\u0007", ".", "x", "y", "X", "r", "Rive", "river", "River", "RIVER", "Rivers", "riverriver", "a ", "A ", " a", "the river", "stream", "\u00e9", "\u{1F600}"];
    let kept = 0;
    for (const query of ["river", "River", "x", "e", "a ", " "])
      for (const caseSensitive of [false, true]) for (const wholeWord of [false, true]) for (const titles of [false, true]) {
        const opts = { caseSensitive, wholeWord, titles };
        const words = typed.filter((word) => countedWith(query, word, opts) === null);
        kept += words.length;
        expect([...new Set(words.map((word) => counts(query, word, opts)))], JSON.stringify([query, opts])).toHaveLength(1);
      }
    expect(kept).toBeGreaterThan(700);
  });
});

describe("footnote text in project find and replace (ED-5)", () => {
  const ref = (id: string): JSONContent => ({ type: "footnoteReference", attrs: { id } });
  function withNotes(): Project {
    const base = project([
      entry("e1", "Opening", doc(para(txt("Body"), ref("f1"), txt(" and "), ref("f2")))),
      entry("e2", "Cat notes", doc(para(txt("A cat again."), ref("f4")))),
    ]);
    return {
      ...base,
      research: {
        sources: [],
        notes: [],
        footnotes: [
          { id: "f1", text: "The cat sat" },
          { id: "f2", text: "", sourceId: "s1" },
          { id: "f3", text: "A cat nobody references" },
          { id: "f4", text: "Cat and cat" },
        ],
      },
    } as Project;
  }

  it("lists a referenced footnote's text with its section, count and snippet; skips one no section references", () => {
    const hits = findFootnotesInProject(withNotes(), "cat", plain);
    expect(hits).toEqual([
      { footnoteId: "f1", entryId: "e1", count: 1, snippet: "The cat sat" },
      { footnoteId: "f4", entryId: "e2", count: 2, snippet: "Cat and cat" },
    ]);
    expect(findFootnotesInProject(withNotes(), "", plain)).toEqual([]);
    expect(findFootnotesInProject(withNotes(), "nobody", plain)).toEqual([]);
  });

  it("replaceInProject changes referenced footnote text, counts it, and leaves source-only and unreferenced footnotes alone", () => {
    const before = withNotes();
    const out = replaceInProject(before, "cat", "dog", plain);
    // body: "A cat again." (1); footnotes: f1 (1), f4 (2); f3 is not referenced.
    expect(out.replaced).toBe(4);
    const notes = out.project.research!.footnotes;
    expect(notes.find((n) => n.id === "f1")!.text).toBe("The dog sat");
    expect(notes.find((n) => n.id === "f4")!.text).toBe("dog and dog");
    expect(notes.find((n) => n.id === "f3")!.text).toBe("A cat nobody references");
    expect(notes.find((n) => n.id === "f2")).toBe(before.research!.footnotes[1]);
    expect(before.research!.footnotes[0].text).toBe("The cat sat");
  });

  it("returns the same research object when no footnote changes", () => {
    const before = withNotes();
    const out = replaceInProject(before, "sat", "stood", plain);
    expect(out.replaced).toBe(1);
    expect(out.project.research!.footnotes.find((n) => n.id === "f1")!.text).toBe("The cat stood");
    const none = replaceInProject(before, "A cat again", "x", plain);
    expect(none.project.research).toBe(before.research);
  });
});

describe("synopses, fragment origins and comment quotes in project replace (ED-6)", () => {
  const schema = getSchema(documentExtensions());
  const wholeWord = { caseSensitive: false, wholeWord: true };

  /** One section "The cat sat." with a synopsis and a comment on "cat" (anchored unless `anchored` is false). */
  function withComment(content: JSONContent, quote: string, anchored = true): { project: Project; annotation: Annotation } {
    const e = entry("e1", "Opening", content);
    const node = schema.nodeFromJSON(content);
    const from = posOf(node, quote);
    const anchor = anchored ? createCommentAnchor(node, from, from + quote.length, e.contentRevision!) ?? undefined : undefined;
    const annotation: Annotation = {
      id: "a1", entryId: "e1", quote, text: "cat is wrong", resolved: false, createdAt: "2026-01-01T00:00:00.000Z",
      kind: "comment", ...(anchor ? { anchor } : {}),
    };
    return { project: { ...project([e]), annotations: [annotation] }, annotation };
  }

  it("rewrites a synopsis and a fragment's origin context, counts them in replaced and hidden, and leaves the body, plain text and revision alone", () => {
    const e = entry("e1", "Opening", doc(para(txt("Nothing here."))));
    e.text = "Nothing here.";
    e.synopsis = "the cat";
    e.origin = { sectionId: "s0", sectionTitle: "Old", from: 0, to: 3, context: "a cat sat", removedAt: "2026-01-01T00:00:00.000Z" };
    const before = project([e]);
    const out = replaceInProject(before, "cat", "dog", plain);
    expect(out.replaced).toBe(2);
    expect(out.hidden).toBe(2);
    const next = out.project.entries[0];
    expect(next.synopsis).toBe("the dog");
    expect(next.origin!.context).toBe("a dog sat");
    expect(next.content).toBe(e.content);
    expect(next.text).toBe("Nothing here.");
    expect(next.contentRevision).toBe(3);
    expect(before.entries[0].synopsis).toBe("the cat");
  });

  it("counts body matches in replaced but not in hidden", () => {
    const e = entry("e1", "Opening", doc(para(txt("The cat sat."))));
    e.synopsis = "cat";
    const out = replaceInProject(project([e]), "cat", "dog", plain);
    expect(out.replaced).toBe(2);
    expect(out.hidden).toBe(1);
    expect(out.project.entries[0].contentRevision).toBe(4);
  });

  it("rewrites a comment's quote but never its text", () => {
    const { project: p } = withComment(doc(para(txt("The cat sat."))), "cat", false);
    const out = replaceInProject(p, "cat", "dog", plain);
    expect(out.replaced).toBe(2);
    expect(out.hidden).toBe(1);
    const a = out.project.annotations![0];
    expect(a.quote).toBe("dog");
    expect(a.text).toBe("cat is wrong");
  });

  it("returns the same annotations array when no quote changes", () => {
    const { project: p } = withComment(doc(para(txt("The cat sat."))), "cat", false);
    const out = replaceInProject(p, "sat", "ran", plain);
    expect(out.project.annotations).toBe(p.annotations);
    expect(out.hidden).toBe(0);
  });

  it("Whole word: a quote that is only part of a longer word in the document keeps its quote", () => {
    const { project: p } = withComment(doc(para(txt("A tomcat sat."))), "cat");
    expect(p.annotations![0].anchor!.prefix).toBe("A tom");
    const out = replaceInProject(p, "cat", "dog", wholeWord);
    expect(out.replaced).toBe(0);
    expect(out.project).toBe(p);
  });

  it("Whole word: a quote that is a whole word in the document is rewritten", () => {
    const { project: p } = withComment(doc(para(txt("The cat sat."))), "cat");
    const out = replaceInProject(p, "cat", "dog", wholeWord);
    expect(out.replaced).toBe(2);
    expect(out.project.annotations![0].quote).toBe("dog");
  });

  it("Whole word with no anchor: the quote is left unchanged", () => {
    const { project: p } = withComment(doc(para(txt("The cat sat."))), "cat", false);
    const out = replaceInProject(p, "cat", "dog", wholeWord);
    expect(out.replaced).toBe(1);
    expect(out.hidden).toBe(0);
    expect(out.project.annotations![0].quote).toBe("cat");
  });

  it("through the project mutation boundary the comment stays attached to the new word", () => {
    const { project: p } = withComment(doc(para(txt("The cat sat."))), "cat");
    const next = withCommentRevisions(p, replaceInProject(p, "cat", "dog", plain).project);
    const a = next.annotations![0];
    expect(a.quote).toBe("dog");
    expect(a.anchor!.status).toBe("attached");
    expect(resolveCommentAnchor(a, schema.nodeFromJSON(next.entries[0].content))).toBeTruthy();
  });

  it("a quote that is no longer unique after the replace stays at its own place, not on the other word", () => {
    const { project: p } = withComment(doc(para(txt("The cat sat. The dog ran."))), "cat");
    const next = withCommentRevisions(p, replaceInProject(p, "cat", "dog", plain).project);
    expect(next.annotations![0].anchor).toMatchObject({ status: "attached", from: 5, to: 8 });
  });

  describe("C1: comments follow the page, never searched by quote", () => {
    const fn: JSONContent = { type: "footnoteReference", attrs: { id: "f1" } };
    function withSpan(content: JSONContent, from: number, to: number, more: Entry[] = []) {
      const e = entry("e1", "One", content);
      const node = schema.nodeFromJSON(content);
      const annotation: Annotation = {
        id: "a1", entryId: "e1", quote: node.textBetween(from, to, "\n"), text: "n", resolved: false,
        createdAt: "2026-01-01T00:00:00.000Z", kind: "comment", anchor: createCommentAnchor(node, from, to, e.contentRevision!)!,
      };
      return { ...project([e, ...more]), annotations: [annotation] };
    }
    const run = (p: Project, query: string, replacement: string, opts = plain) =>
      withCommentRevisions(p, replaceInProject(p, query, replacement, opts).project);

    it("keeps a comment in its own sentence instead of jumping to the second sentence", () => {
      const p = withSpan(doc(para(txt("very very very nice. so nice."))), 6, 20);
      const next = run(p, "very very", "so");
      expect(next.annotations![0]).toMatchObject({ quote: " very nice", anchor: { status: "attached", from: 3, to: 13 } });
    });

    it("leaves a comment on an untouched sentence with a footnote mark inside it where it was", () => {
      const p = withSpan(doc(para(txt("He left."), fn, txt(" Then rain fell.")), para(txt("He left. Then rain fell."))), 4, 15);
      const next = run(p, "left. Then", "went. Later");
      expect(next.annotations![0]).toMatchObject({ quote: "left. Then", anchor: { status: "attached", from: 4, to: 15 } });
    });

    it("keeps an untouched comment attached and moved when another word in the section grows", () => {
      const p = withSpan(doc(para(txt("cat sees Echo"))), 10, 14);
      const next = run(p, "cat", "kitten");
      expect(next.annotations![0]).toMatchObject({ quote: "Echo", anchor: { status: "attached", from: 13, to: 17 } });
    });

    it("detaches a comment whose words are replaced by nothing and keeps its quote", () => {
      const p = withSpan(doc(para(txt("The cat sat. So."))), 5, 8);
      const next = run(p, "cat", "");
      expect(next.annotations![0]).toMatchObject({ quote: "cat", anchor: { status: "detached" } });
    });

    it("keeps the revision and comment of a page that already reads right through the next typed letter", () => {
      const other = entry("e2", "Two", doc(para(txt("The internet."))));
      const p = withSpan(doc(para(txt("Our Internet Echo"))), 5, 13, [other]);
      const replaced = run(p, "internet", "Internet");
      expect(replaced.entries[0].contentRevision).toBe(p.entries[0].contentRevision);
      expect(replaced.annotations![0].anchor).toMatchObject({ status: "attached", from: 5, to: 13, entryRevision: p.entries[0].contentRevision });

      const docBefore = schema.nodeFromJSON(replaced.entries[0].content);
      const transaction = EditorState.create({ doc: docBefore }).tr.insertText("X", 1);
      const edited = { ...replaced, entries: replaced.entries.map((e) => (e.id === "e1" ? { ...e, content: transaction.doc.toJSON() } : e)) };
      const after = withCommentRevisions(replaced, edited, { entryId: "e1", transaction });
      expect(after.annotations![0]).toMatchObject({ quote: "Internet", anchor: { status: "attached", from: 6, to: 14 } });
    });
  });
});
