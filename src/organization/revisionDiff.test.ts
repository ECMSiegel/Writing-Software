import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/react";
import { EditorState } from "@tiptap/pm/state";
import { entry, newProject, validateProject, type Project } from "../model";
import { createCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { applyRestorePatch, boundedGraphemeExcerpt, compareEntries, createRestorePatch } from "./revisionDiff";
import { RevisionComparison } from "./RevisionComparison";

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
function fixture(text: string) {
  const project = newProject("Draft");
  const section = project.entries[0];
  section.content = { type: "doc", content: [paragraph(text)] };
  section.text = text;
  return { project, section };
}

describe("revision comparison", () => {
  it("aligns unchanged blocks around an inserted paragraph", () => {
    const before = fixture("First").section;
    before.content.content = [paragraph("First"), paragraph("Keep")];
    const current = structuredClone(before);
    current.content.content = [paragraph("First"), paragraph("Inserted"), paragraph("Keep")];
    const diff = compareEntries(before, current);
    expect(diff.oversized).toBe(false);
    expect(diff.blocks.map((block) => [block.beforeIndex, block.currentIndex, block.status])).toEqual([
      [0, 0, "unchanged"], [null, 1, "added"], [1, 2, "unchanged"],
    ]);
  });

  it("does not guess a restore target when an insertion and edit share an unmatched run", () => {
    const before = fixture("First").section;
    before.content.content = [paragraph("First"), paragraph("Old passage"), paragraph("Last")];
    const current = structuredClone(before);
    current.content.content = [paragraph("First"), paragraph("Inserted"), paragraph("Edited passage"), paragraph("Last")];
    const diff = compareEntries(before, current);
    const ambiguous = diff.blocks.filter((block) => block.beforeIndex === 1 || block.currentIndex === 1 || block.currentIndex === 2);
    expect(ambiguous.map((block) => block.status)).toEqual(["deleted", "added", "added"]);
    expect(ambiguous.some((block) => createRestorePatch(before, current, 2, block) !== null)).toBe(false);
  });

  it("says a moved paragraph was moved, with each column in its own order", () => {
    const { project: before } = fixture("one");
    before.entries[0].content.content = ["one", "two", "three"].map(paragraph);
    const current = structuredClone(before);
    current.entries[0].content.content = ["three", "one", "two"].map(paragraph);
    const diff = compareEntries(before.entries[0], current.entries[0]);
    expect(diff.blocks.map((block) => [block.beforeIndex, block.currentIndex, block.status])).toEqual([
      [2, 0, "moved"], [0, 1, "unchanged"], [1, 2, "unchanged"],
    ]);
    expect(diff.blocks[0].structuralChanges).toEqual(["Block moved"]);
    expect(diff.summary).toBe("1 changed passage.");
    const shown = renderToStaticMarkup(createElement(RevisionComparison, { before, current, onRestore: () => {} }));
    const column = (name: string) =>
      [...shown.split(`aria-label="${name}"`)[1].split("</section>")[0].matchAll(/<p>(?:<span>)?(one|two|three)/g)].map((m) => m[1]);
    expect(column("Snapshot version")).toEqual(["one", "two", "three"]);
    expect(column("Current version")).toEqual(["three", "one", "two"]);
    // New words above the moved paragraph stay above it.
    current.entries[0].content.content = ["new", "three", "one", "two"].map(paragraph);
    expect(compareEntries(before.entries[0], current.entries[0]).blocks.map((block) => [block.beforeIndex, block.currentIndex, block.status])).toEqual([
      [null, 0, "added"], [2, 1, "moved"], [0, 2, "unchanged"], [1, 3, "unchanged"],
    ]);
  });

  it("reports changed words while preserving combining and RTL graphemes", () => {
    const before = fixture("Cafe\u0301 שלום old word").section;
    const current = structuredClone(before);
    current.content.content![0] = paragraph("Cafe\u0301 שלום new word");
    const diff = compareEntries(before, current);
    const changed = diff.blocks.find((block) => block.status === "changed");
    expect(changed).toBeDefined();
    expect(changed!.beforeSpans.some((span) => span.kind === "deleted" && span.text.includes("old"))).toBe(true);
    expect(changed!.currentSpans.some((span) => span.kind === "added" && span.text.includes("new"))).toBe(true);
    expect(changed!.beforeSpans.map((span) => span.text).join("")).toBe("Cafe\u0301 שלום old word");
  });

  it("restores only the aligned current block and rejects stale revisions or content", () => {
    const { project, section: before } = fixture("Before paragraph");
    const current = structuredClone(before);
    current.content.content = [paragraph("New paragraph")];
    current.text = "New paragraph";
    project.entries = [current];
    project.revision++;
    const block = compareEntries(before, current).blocks[0];
    const patch = createRestorePatch(before, current, project.revision, block);
    expect(patch).not.toBeNull();
    const restored = applyRestorePatch(project, patch!);
    expect(restored.revision).toBe(project.revision);
    expect(restored.entries[0].text).toBe("Before paragraph");
    expect(() => applyRestorePatch({ ...project, revision: project.revision + 1 }, patch!)).toThrow(/project changed/i);
    expect(() => applyRestorePatch({ ...project, entries: [{ ...current, content: { type: "doc", content: [paragraph("Different one")] } }] }, patch!)).toThrow(/passage changed/i);
  });

  it("restores at the aligned live position when an earlier paragraph was inserted", () => {
    const before = fixture("Anchor").section;
    before.content.content = [paragraph("Anchor"), paragraph("Old target"), paragraph("Ending")];
    const current = structuredClone(before);
    current.content.content = [paragraph("Inserted earlier"), paragraph("Anchor"), paragraph("New target"), paragraph("Ending")];
    const project = newProject("Shifted target");
    project.entries = [current];
    const block = compareEntries(before, current).blocks.find((item) => item.beforeIndex === 1)!;
    expect(block.currentIndex).toBe(2);
    const patch = createRestorePatch(before, current, project.revision, block)!;
    const restored = applyRestorePatch(project, patch);
    expect(restored.entries[0].content.content?.map((node) => node.content?.[0]?.text)).toEqual([
      "Inserted earlier", "Anchor", "Old target", "Ending",
    ]);
  });

  it("refuses a passage whose historical footnote is missing", () => {
    const { project, section: before } = fixture("Citation");
    before.content.content = [{ type: "paragraph", content: [{ type: "footnoteReference", attrs: { id: "gone" } }] }];
    const current = structuredClone(before);
    current.content.content = [paragraph("Plain")];
    project.entries = [current];
    project.revision++;
    const patch = createRestorePatch(before, current, project.revision, compareEntries(before, current).blocks[0]);
    expect(patch).not.toBeNull();
    expect(() => applyRestorePatch(project, patch!)).toThrow(/footnote that is not available/i);
  });

  it("keeps historical marks in the restored rich-text paragraph", () => {
    const { project, section: before } = fixture("Bold words");
    before.content.content = [{ type: "paragraph", content: [{ type: "text", text: "Bold words", marks: [{ type: "bold" }] }] }];
    const current = structuredClone(before);
    current.content.content = [paragraph("Plain words")];
    project.entries = [current];
    project.revision++;
    const block = compareEntries(before, current).blocks[0];
    const patch = createRestorePatch(before, current, project.revision, block)!;
    const restored = applyRestorePatch(project, patch);
    expect(restored.entries[0].content.content![0].content![0].marks).toEqual([{ type: "bold" }]);
  });

  it("uses ProseMirror node positions across atom and page-break blocks", () => {
    const { project, section: before } = fixture("Old target");
    const prefix = { type: "paragraph", content: [
      { type: "text", text: "Footnote " },
      { type: "footnoteReference", attrs: { id: "note" } },
    ] };
    before.content.content = [prefix, { type: "pageBreak" }, paragraph("Old target")];
    const current = structuredClone(before);
    current.content.content![2] = paragraph("New target");
    project.research = { sources: [], notes: [], footnotes: [{ id: "note", text: "A source note" }] };
    project.entries = [current];
    project.revision++;
    const block = compareEntries(before, current).blocks.find((item) => item.beforeIndex === 2)!;
    const patch = createRestorePatch(before, current, project.revision, block)!;
    const doc = getSchema(documentExtensions()).nodeFromJSON(current.content);
    const expected = doc.child(0).nodeSize + doc.child(1).nodeSize;
    expect(patch.from).toBe(expected);
    expect(patch.to).toBe(expected + doc.child(2).nodeSize);
    expect(applyRestorePatch(project, patch).entries[0].text).toContain("Old target");
  });

  it("detaches only affected comments and preserves additive entry metadata", () => {
    const { project, section: before } = fixture("Original");
    (before as typeof before & { futureField?: unknown }).futureField = { kept: true };
    const current = structuredClone(before);
    current.content.content = [paragraph("Changed")];
    project.entries = [current];
    project.revision++;
    project.annotations = [
      { id: "a", entryId: current.id, quote: "Changed", text: "note", resolved: false, createdAt: "now", kind: "comment", anchor: { version: 1, from: 1, to: 8, entryRevision: 0, prefix: "", suffix: "", status: "attached" } },
      { id: "b", entryId: "other", quote: "Other", text: "keep", resolved: false, createdAt: "now", kind: "comment" },
    ];
    const patch = createRestorePatch(before, current, project.revision, compareEntries(before, current).blocks[0])!;
    const restored = applyRestorePatch(project, patch);
    expect((restored.entries[0] as typeof before & { futureField?: unknown }).futureField).toEqual({ kept: true });
    expect(restored.annotations?.[0].anchor).toMatchObject({ status: "detached", entryRevision: 1 });
    expect(restored.annotations?.[1]).toEqual(project.annotations[1]);
  });

  describe("annotations when one passage is restored", () => {
    const schema = getSchema(documentExtensions());
    const read = (p: Project) => schema.nodeFromJSON(p.entries[0].content);
    function written(...texts: string[]) {
      const project = newProject("Passage");
      project.revision = 1;
      const id = "11111111-1111-4111-8111-111111111111"; // the two versions of one section
      project.order = [id];
      project.entries = [{ ...project.entries[0], id, contentRevision: 0, content: { type: "doc", content: texts.map(paragraph) } }];
      project.annotations = [];
      return project;
    }
    /** A comment on the `nth` place `words` stand. */
    function comment(p: Project, words: string, nth = 0, id = words): Project {
      const found: number[] = [];
      read(p).descendants((node, pos) => {
        if (!node.isText) return;
        for (let at = node.text!.indexOf(words); at >= 0; at = node.text!.indexOf(words, at + 1)) found.push(pos + at);
      });
      const anchor = createCommentAnchor(read(p), found[nth], found[nth] + words.length, p.entries[0].contentRevision!)!;
      return { ...p, annotations: [...p.annotations!, { id, entryId: p.entries[0].id, quote: words, text: "note", resolved: false, createdAt: "now", kind: "comment", anchor }] };
    }
    /** A comment across the `from` and `to` words. */
    function across(p: Project, from: string, to: string): Project {
      const doc = read(p);
      let a = 0, b = 0;
      doc.descendants((node, pos) => {
        if (!node.isText) return;
        if (node.text!.includes(from)) a = pos + node.text!.indexOf(from);
        if (node.text!.includes(to)) b = pos + node.text!.indexOf(to) + to.length;
      });
      const anchor = createCommentAnchor(doc, a, b, p.entries[0].contentRevision!)!;
      return { ...p, annotations: [{ id: "across", entryId: p.entries[0].id, quote: doc.textBetween(a, b, "\n"), text: "note", resolved: false, createdAt: "now", kind: "comment", anchor }] };
    }
    function edit(p: Project, make: (state: EditorState) => EditorState["tr"]): Project {
      const transaction = make(EditorState.create({ doc: read(p) }));
      const next = { ...p, entries: [{ ...p.entries[0], content: transaction.doc.toJSON() }] };
      return withCommentRevisions(p, next, { entryId: p.entries[0].id, transaction });
    }
    const cut = (p: Project, words: string) => {
      let at = -1;
      read(p).descendants((node, pos) => { if (at < 0 && node.isText && node.text!.includes(words)) at = pos + node.text!.indexOf(words); });
      return edit(p, (state) => state.tr.delete(at, at + words.length));
    };
    /** As the app restores a passage: the patch, then the boundary that every change goes through. */
    function restore(current: Project, old: Project, block = 0): Project {
      const found = compareEntries(old.entries[0], current.entries[0]).blocks.find((item) => item.currentIndex === block)!;
      const patch = createRestorePatch(old.entries[0], current.entries[0], current.revision, found)!;
      return withCommentRevisions(current, applyRestorePatch(current, patch));
    }
    const shown = (p: Project) => p.annotations!.map((a) =>
      a.anchor!.status === "attached"
        ? resolveCommentAnchor(a, read(p)) && a.anchor!.entryRevision === p.entries[0].contentRevision
          ? read(p).textBetween(a.anchor!.from, a.anchor!.to, "\n") + "@" + a.anchor!.from : "unresolved"
        : a.anchor!.lost ? "lost@" + a.anchor!.from : "detached");

    it("keeps comments outside the passage attached and marks one inside it lost", () => {
      const old = written("First line.", "The quick fox runs.", "Last line.");
      let current = written("First line.", "The slow dog runs.", "Last line.");
      current = comment(comment(comment(current, "First"), "slow dog"), "Last");

      const restored = restore(current, old, 1);

      expect(shown(restored)).toEqual(["First@1", "lost@18", "Last@35"]);
      expect(() => validateProject(restored)).not.toThrow();
    });

    it("keeps a comment inside the restored passage on words that did not change", () => {
      const old = written("The quick fox runs home.");
      const current = comment(comment(written("The slow fox runs home."), "home"), "The");

      expect(shown(restore(current, old))).toEqual(["home@20", "The@1"]);
    });

    it("brings back the end of a comment with line breaks inside, too", () => {
      const lines = (p: Project): Project => ({ ...p, entries: [{ ...p.entries[0], content: { type: "doc", content: [{ type: "paragraph", content: [
        { type: "text", text: "Say Echo" }, { type: "hardBreak" }, { type: "hardBreak" }, { type: "text", text: "now please." },
      ] }] } }] });
      const old = lines(written("x"));
      const whole = across(lines(written("x")), "Echo", "now");
      const at = whole.annotations![0].anchor!;
      const current = edit(whole, (state) => state.tr.delete(at.to - 1, at.to)); // "Echo no" is left

      const [restored] = restore(current, old).annotations!;
      expect([restored.anchor!.status, restored.quote, restored.anchor!.from, restored.anchor!.to]).toEqual(["attached", "Echonow", at.from, at.to]);
    });

    it("leaves a lost comment lost when its words stand elsewhere with the same text around them", () => {
      const line = "We went out to the far shore and there we saw the grey heron stand in the reeds by the water until dusk came down.";
      const old = written(line, "Old words.", line);
      let current = comment(written(line, "New words.", line), "heron");
      current = cut(current, "heron ");
      const spot = shown(current);

      expect(shown(restore(current, old, 1))).toEqual(spot);
    });

    it("keeps the ends of a comment that runs across the restored passage, with the old words inside", () => {
      const old = written("Start here.", "Old middle.", "End there.");
      const current = across(written("Start here.", "New center.", "End there."), "rt here", "End");

      const restored = restore(current, old, 1);

      expect(restored.annotations![0].quote).toBe("rt here.\nOld middle.\nEnd");
      expect(restored.annotations![0].anchor!.status).toBe("attached");
    });

    it("cuts a comment that runs into the restored passage down to the words outside it", () => {
      const old = written("Start here.", "Old middle.");
      const current = across(written("Start here.", "New center."), "here", "center");

      const restored = restore(current, old, 1);

      expect(shown(restored)).toEqual(["here.@7"]);
    });

    it("loses a comment that keeps only a space outside the restored passage", () => {
      const old = written("Here ", "middle");
      const current = across(written("Here ", "center"), " ", "center");

      expect(shown(restore(current, old, 1))).toEqual(["lost@5"]);
    });

    it("lets go of a comment where equal letters leave the place of the change uncertain", () => {
      const old = written("Go: ab ab. End");
      let current = written("Go: ab ab ab. End");
      current = comment(comment(comment(current, "Go:"), "ab", 1, "second"), ". End");

      expect(shown(restore(current, old))).toEqual(["Go:@1", "detached", ". End@10"]);
    });

    it("forgets the spot of a lost comment inside the uncertain part when its words do not come back there", () => {
      const old = written("Go: ab ab ab ab. End");
      const current = edit(comment(written("Go: ab ab ab. End"), "ab", 1, "second"), (state) => state.tr.delete(8, 11));
      expect(shown(current)).toEqual(["lost@8"]);

      expect(shown(restore(current, old))).toEqual(["detached"]);
    });

    it.each([
      ["Say now never.", "now"], // the next word begins with the same letter
      ["See the tall trees.", "the"],
      ["Go: ab ab ab. End", "ab"],
    ])("brings a lost comment back whatever stands beside its spot: %s", (line, words) => {
      const start = comment(written(line), words);
      const lost = cut(start, words + " ");
      expect(shown(lost)[0]).toMatch(/^lost/);

      expect(shown(restore(lost, written(line)))).toEqual(shown(start));
    });

    it("brings back all of a comment whose letters went one by one, also when some were left", () => {
      const old = written("Say Echo now.");
      const start = comment(written("Say Echo now."), "Echo");
      const back = (p: Project, letters: number) => {
        for (let at = 9; at > 9 - letters; at--) p = edit(p, (state) => state.tr.delete(at - 1, at));
        return p;
      };
      const gone = back(start, 4);
      expect(shown(gone)).toEqual(["lost@5"]);
      expect(shown(restore(gone, old))).toEqual(["Echo@5"]);

      const half = back(comment(written("Say Echo now."), "Echo"), 2);
      expect(shown(half)).toEqual(["Ec@5"]);
      expect(shown(restore(half, old))).toEqual(["Echo@5"]);
    });

    it("brings back a comment in a sentence that was deleted whole, and only where its words stood", () => {
      const line = "First one. A dog barked. Last one.";
      const start = comment(written(line), "dog");
      const lost = cut(start, "A dog barked. ");
      expect(shown(lost)[0]).toMatch(/^lost/);
      expect(shown(restore(lost, written(line)))).toEqual(shown(start));

      // The words come back in another sentence: they are not the ones it stood on.
      expect(shown(restore(lost, written("First one. No dog came. Last one.")))[0]).toMatch(/^(lost|detached)/);
    });

    it("changes no comment when the restored passage reads as the live one", () => {
      const old = written("Same words.", "Other.");
      const current = comment(written("Same words.", "Changed."), "words");

      expect(shown(restore(current, old, 0))).toEqual(["words@6"]);
      expect(shown(edit(restore(current, old, 0), (state) => state.tr.insertText("z", 1)))).toEqual(["words@7"]);
    });
  });

  it("marks very large block lists as oversized instead of guessing", () => {
    const before = entry("section", "Large");
    before.content = { type: "doc", content: Array.from({ length: 401 }, () => paragraph("x")) };
    const current = structuredClone(before);
    expect(compareEntries(before, current).oversized).toBe(true);
  });

  it("bounds serialized rich-text metadata even when visible prose is short", () => {
    const before = entry("section", "Large metadata");
    const link = { type: "text", text: "x", marks: [{ type: "link", attrs: { href: `https://${"a".repeat(600_000)}` } }] };
    before.content = { type: "doc", content: [{ type: "paragraph", content: [link] }] };
    const current = structuredClone(before);
    expect(compareEntries(before, current).oversized).toBe(true);
  });

  it("keeps excerpt boundaries around emoji, combining marks, ZWJ, and RTL graphemes", () => {
    expect(boundedGraphemeExcerpt("A😀B", 2, 2)).toBe("😀");
    expect(boundedGraphemeExcerpt("e\u0301X", 1, 2)).toBe("e\u0301");
    expect(boundedGraphemeExcerpt("👩‍👩‍👧‍👦x", 3, 20)).toBe("👩‍👩‍👧‍👦x");
    expect(boundedGraphemeExcerpt("שלום😀", 4, 2)).toBe("😀");
    expect(boundedGraphemeExcerpt("😀x", 0, 1)).toBeNull();
    expect(boundedGraphemeExcerpt("A😀B", 1, 1)).toBeNull();
  });

});
