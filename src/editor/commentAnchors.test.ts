import { afterEach, describe, expect, it } from "vitest";
import { Editor, getSchema, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { Annotation, Project } from "../model";
import { documentExtensions } from "./extensions";
import {
  buildQuoteInsertion,
  createCommentAnchor,
  mapCommentAnchors,
  migrateLegacyCommentAnchor,
  resolveCommentAnchor,
  withCommentRevisions,
} from "./commentAnchors";
import { composeHeld, heldRepair, holdOnMount } from "./mountRepair";
import { splitEntry } from "../organization/splitMerge";
import betaFixture from "../../tests/fixtures/beta-synthetic-project.json";

const schema = getSchema(documentExtensions());
const entryId = "entry-1";
const stamp = "2026-10-20T12:00:00.000Z";

type AnchoredAnnotation = Annotation & {
  anchor: {
    version: 1;
    from: number;
    to: number;
    entryRevision: number;
    prefix: string;
    suffix: string;
    status: "attached" | "detached" | "ambiguous";
  };
};

function annotation(
  doc: ProseMirrorNode,
  from: number,
  to: number,
  quote: string,
): AnchoredAnnotation {
  const anchor = createCommentAnchor(doc, from, to, 4);
  if (!anchor) throw new Error("Invalid test annotation range");
  return {
    id: "comment-1",
    entryId,
    quote,
    text: "Review this passage",
    resolved: false,
    createdAt: stamp,
    kind: "comment",
    anchor,
  };
}

function docWithText(text: string) {
  return schema.nodes.doc.create(null, [
    schema.nodes.paragraph.create(null, schema.text(text)),
  ]);
}

function selectionTransaction(doc: ReturnType<typeof docWithText>) {
  const state = EditorState.create({ schema, doc });
  let transaction: Transaction = state.tr;
  return {
    state,
    apply(edit: (tr: Transaction) => Transaction) {
      transaction = edit(transaction);
      return transaction;
    },
  };
}

function projectWithDoc(
  doc: ReturnType<typeof docWithText>,
  contentRevision = 0,
  annotations: Annotation[] = [],
): Project {
  return {
    id: "project-1",
    title: "Anchor fixture",
    createdAt: stamp,
    updatedAt: stamp,
    revision: 1,
    order: [entryId],
    entries: [
      {
        id: entryId,
        kind: "section",
        title: "Opening",
        content: doc.toJSON() as JSONContent,
        contentRevision,
        text: doc.textContent,
        updatedAt: stamp,
        origin: null,
      },
    ],
    annotations,
  };
}

describe("persistent comment anchors", () => {
  it("keeps the second identical occurrence when text is inserted before it", () => {
    const text = "Echo gap Echo";
    const second = text.lastIndexOf("Echo");
    const doc = docWithText(text);
    const anchored = annotation(doc, 1 + second, 1 + second + "Echo".length, "Echo");
    const { apply } = selectionTransaction(doc);
    const transaction = apply((tr) => tr.insertText("New ", 1));

    const mapped = mapCommentAnchors(
      [anchored],
      entryId,
      transaction,
      5,
    )[0] as AnchoredAnnotation;
    const range = resolveCommentAnchor(mapped, transaction.doc);

    expect(mapped.anchor.status).toBe("attached");
    expect(mapped.anchor.entryRevision).toBe(5);
    expect(mapped.anchor.prefix).toContain("New Echo gap ");
    expect(range).toEqual({ from: 1 + second + 4, to: 1 + second + 4 + 4 });
    expect(transaction.doc.textBetween(range!.from, range!.to)).toBe("Echo");
  });

  it("updates the anchored quote when text is inserted inside its range", () => {
    const doc = docWithText("A passage remains.");
    const from = 3;
    const to = from + "passage".length;
    const anchored = annotation(doc, from, to, "passage");
    const { apply } = selectionTransaction(doc);
    const transaction = apply((tr) => tr.insertText("new ", from + 3));

    const mapped = mapCommentAnchors(
      [anchored],
      entryId,
      transaction,
      5,
    )[0] as AnchoredAnnotation;

    expect(mapped.quote).toBe("pasnew sage");
    expect(mapped.anchor.status).toBe("attached");
    expect(mapped.anchor.entryRevision).toBe(5);
  });

  it("resolves one anchored range across marked text nodes after a mapped edit", () => {
    const paragraph = schema.nodes.paragraph.create(null, [
      schema.text("Before "),
      schema.text("marked", [schema.marks.bold.create()]),
      schema.text(" passage after"),
    ]);
    const doc = schema.nodes.doc.create(null, [paragraph]);
    const quote = "Before marked passage after";
    const anchored = annotation(doc, 1, 1 + quote.length, quote);
    const { apply } = selectionTransaction(doc);
    const transaction = apply((tr) => tr.insertText("Added ", 1));

    const mapped = mapCommentAnchors(
      [anchored],
      entryId,
      transaction,
      5,
    )[0] as AnchoredAnnotation;
    const range = resolveCommentAnchor(mapped, transaction.doc);

    expect(range).toEqual({ from: 7, to: 7 + quote.length });
    expect(transaction.doc.textBetween(range!.from, range!.to, "\n")).toBe(quote);
  });

  it("creates exact ranges across marked nodes and migrates only a unique legacy match", () => {
    const paragraph = schema.nodes.paragraph.create(null, [
      schema.text("A unique "),
      schema.text("passage", [schema.marks.italic.create()]),
    ]);
    const doc = schema.nodes.doc.create(null, [paragraph]);
    const quote = "A unique passage";
    const anchor = createCommentAnchor(doc, 1, 1 + quote.length, 6);
    const legacy = { ...annotation(doc, 1, 1 + quote.length, quote), anchor: undefined };
    const migrated = migrateLegacyCommentAnchor(legacy, doc, 6);

    expect(anchor?.status).toBe("attached");
    expect(anchor?.entryRevision).toBe(6);
    expect(migrated.anchor).toEqual(anchor);
    expect(resolveCommentAnchor(migrated, doc)).toEqual({ from: 1, to: 1 + quote.length });
  });

  it("rejects an exact quote when its saved context no longer matches", () => {
    const doc = docWithText("Before Echo After");
    const from = 1 + "Before ".length;
    const anchor = createCommentAnchor(doc, from, from + 4, 3)!;
    const anchored = {
      ...annotation(doc, from, from + 4, "Echo"),
      anchor: { ...anchor, prefix: "Stale prefix" },
    };

    expect(resolveCommentAnchor(anchored, doc)).toBeNull();
  });

  it("detaches a stale-context anchor before a later edit can refresh context", () => {
    const doc = docWithText("Before Echo After");
    const from = 1 + "Before ".length;
    const anchor = createCommentAnchor(doc, from, from + 4, 4)!;
    const stale = {
      ...annotation(doc, from, from + 4, "Echo"),
      anchor: { ...anchor, prefix: "Stale prefix" },
    };
    const { apply } = selectionTransaction(doc);
    const transaction = apply((tr) => tr.insertText("New ", 1));

    const mapped = mapCommentAnchors([stale], entryId, transaction, 5)[0];

    expect(mapped.anchor?.status).toBe("detached");
    expect(mapped.anchor?.entryRevision).toBe(5);
    expect(resolveCommentAnchor(mapped, transaction.doc)).toBeNull();
  });

  it("marks duplicate legacy text ambiguous rather than choosing the first occurrence", () => {
    const doc = docWithText("Same passage, then Same passage");
    const legacy = {
      ...annotation(doc, 1, 1 + "Same passage".length, "Same passage"),
      anchor: undefined,
    };
    const migrated = migrateLegacyCommentAnchor(legacy, doc, 5);

    expect(migrated.anchor?.status).toBe("ambiguous");
    expect(resolveCommentAnchor(migrated, doc)).toBeNull();
  });

  it("migrates a unique legacy quote spanning paragraph boundaries", () => {
    const first = "A multi-paragraph";
    const second = " passage remains unique.";
    const doc = schema.nodes.doc.create(null, [
      schema.nodes.paragraph.create(null, schema.text(first)),
      schema.nodes.paragraph.create(null, schema.text(second)),
    ]);
    const from = 1;
    const to = doc.content.size - 1;
    const quote = doc.textBetween(from, to, "\n");
    const legacy = { ...annotation(doc, from, to, quote), anchor: undefined };

    const migrated = migrateLegacyCommentAnchor(legacy, doc, 9);

    expect(migrated.anchor?.status).toBe("attached");
    expect(resolveCommentAnchor(migrated, doc)).toEqual({ from, to });
  });

  it("resolves and maps an attached cross-paragraph range containing marked text", () => {
    const firstParagraph = schema.nodes.paragraph.create(null, [
      schema.text("First "),
      schema.text("marked", [schema.marks.bold.create()]),
    ]);
    const secondParagraph = schema.nodes.paragraph.create(null, [
      schema.text("paragraph "),
      schema.text("quote", [schema.marks.italic.create()]),
    ]);
    const doc = schema.nodes.doc.create(null, [firstParagraph, secondParagraph]);
    const from = 1;
    const to = doc.content.size - 1;
    const quote = doc.textBetween(from, to, "\n");
    const anchor = createCommentAnchor(doc, from, to, 4)!;
    const anchored = { ...annotation(doc, from, to, quote), anchor };
    const { apply } = selectionTransaction(doc);
    const transaction = apply((tr) => tr.insertText("Added ", 1));

    const mapped = mapCommentAnchors([anchored], entryId, transaction, 5)[0];
    const range = resolveCommentAnchor(mapped, transaction.doc);

    expect(range).toEqual({ from: from + 6, to: to + 6 });
    expect(transaction.doc.textBetween(range!.from, range!.to, "\n")).toBe(quote);
  });

  it("detaches a deleted occurrence instead of resolving the duplicate elsewhere", () => {
    const text = "Echo gap Echo";
    const second = text.lastIndexOf("Echo");
    const from = 1 + second;
    const to = from + "Echo".length;
    const doc = docWithText(text);
    const anchored = annotation(doc, from, to, "Echo");
    const { apply } = selectionTransaction(doc);
    const transaction = apply((tr) => tr.delete(from, to));

    const mapped = mapCommentAnchors(
      [anchored],
      entryId,
      transaction,
      5,
    )[0] as AnchoredAnnotation;

    expect(mapped.anchor.status).toBe("detached");
    expect(resolveCommentAnchor(mapped, transaction.doc)).toBeNull();
    expect(transaction.doc.textContent).toBe("Echo gap ");
  });

  it("builds a multi-paragraph quotation with its reference in the final paragraph", () => {
    const firstParagraph = Array.from({ length: 51 }, (_, index) => `First${index}`).join(" ");
    const finalParagraph = Array.from({ length: 51 }, (_, index) => `Final${index}`).join(" ");
    const note = {
      kind: "quote",
      text: `${firstParagraph}\n\n${finalParagraph}`,
    };
    const insertion = buildQuoteInsertion(note, "footnote-1");
    const quote = insertion.find((node: JSONContent) => node.type === "blockquote");

    expect(quote?.content?.map((node) => node.type)).toEqual([
      "paragraph",
      "paragraph",
    ]);
    expect(quote?.content?.[0]?.content?.map((node) => node.text).join("")).toBe(firstParagraph);
    expect(quote?.content?.[1]?.content?.map((node) => node.text ?? "").join(""))
      .toContain("Final50");
    expect(quote?.content?.[1]?.content?.some((node) => node.type === "footnoteReference"))
      .toBe(true);
    expect(insertion.filter((node: JSONContent) => node.type === "footnoteReference"))
      .toHaveLength(0);
  });

  it("keeps short quotations inline and leaves their citation as an inline sibling", () => {
    const insertion = buildQuoteInsertion(
      { kind: "quote", text: "A short quotation." },
      "footnote-2",
    );

    expect(insertion.map((node) => node.type)).toEqual([
      "text",
      "footnoteReference",
    ]);
    expect(insertion[0].text).toBe("“A short quotation.”");
  });

  it("increments contentRevision once for an exact mapped content transaction", () => {
    const text = "Echo gap Echo";
    const oldDoc = docWithText(text);
    const second = text.lastIndexOf("Echo");
    const anchor = createCommentAnchor(
      oldDoc,
      1 + second,
      1 + second + "Echo".length,
      4,
    )!;
    const anchored = { ...annotation(oldDoc, anchor.from, anchor.to, "Echo"), anchor };
    const previous = projectWithDoc(oldDoc, 4, [anchored]);
    const { apply } = selectionTransaction(oldDoc);
    const transaction = apply((tr) => tr.insertText("New ", 1));
    const next = projectWithDoc(transaction.doc, 91, [anchored]);

    const updated = withCommentRevisions(previous, next, {
      entryId,
      transaction,
    });

    expect(updated.entries[0].contentRevision).toBe(5);
    expect(updated.annotations?.[0].anchor?.entryRevision).toBe(5);
    expect(updated.annotations?.[0].anchor?.from).toBe(1 + second + 4);
    expect(updated.annotations?.[0].anchor?.status).toBe("attached");
  });

  it("increments and detaches when a ReplaceStep replaces an anchor with identical text", () => {
    const oldDoc = docWithText("Echo gap");
    const anchor = createCommentAnchor(oldDoc, 1, 5, 4)!;
    const anchored = { ...annotation(oldDoc, 1, 5, "Echo"), anchor };
    const previous = projectWithDoc(oldDoc, 4, [anchored]);
    const { apply } = selectionTransaction(oldDoc);
    const transaction = apply((tr) =>
      tr.replaceWith(anchor.from, anchor.to, schema.text("Echo")),
    );
    const next = {
      ...previous,
      revision: previous.revision + 1,
      entries: [{ ...previous.entries[0] }],
    };

    expect(transaction.docChanged).toBe(true);
    expect(transaction.doc.eq(oldDoc)).toBe(true);
    const updated = withCommentRevisions(previous, next, {
      entryId,
      transaction,
    });

    expect(updated.entries[0].contentRevision).toBe(5);
    expect(updated.annotations?.[0].anchor?.status).toBe("detached");
    expect(updated.annotations?.[0].anchor?.entryRevision).toBe(5);
  });

  it("uses revision-stamped detached anchors for direct content changes", () => {
    const oldDoc = docWithText("Original passage");
    const anchor = createCommentAnchor(oldDoc, 1, 1 + "Original".length, 7)!;
    const anchored = {
      ...annotation(oldDoc, anchor.from, anchor.to, "Original"),
      anchor,
    };
    const previous = projectWithDoc(oldDoc, 7, [anchored]);
    const next = projectWithDoc(docWithText("Replaced passage"), 500, [anchored]);

    const updated = withCommentRevisions(previous, next);

    expect(updated.entries[0].contentRevision).toBe(8);
    expect(updated.annotations?.[0].quote).toBe("Original");
    expect(updated.annotations?.[0].anchor?.status).toBe("detached");
    expect(updated.annotations?.[0].anchor?.entryRevision).toBe(8);
  });

  it("detaches instead of mapping a transaction whose before document mismatches", () => {
    const oldDoc = docWithText("Original passage");
    const anchor = createCommentAnchor(oldDoc, 1, 1 + "Original".length, 7)!;
    const anchored = {
      ...annotation(oldDoc, anchor.from, anchor.to, "Original"),
      anchor,
    };
    const previous = projectWithDoc(oldDoc, 7, [anchored]);
    const wrongStart = docWithText("Different baseline");
    const { apply } = selectionTransaction(wrongStart);
    const transaction = apply((tr) => tr.insertText("New ", 1));
    const next = projectWithDoc(transaction.doc, 7, [anchored]);

    const updated = withCommentRevisions(previous, next, {
      entryId,
      transaction,
    });

    expect(updated.annotations?.[0].anchor?.status).toBe("detached");
    expect(updated.annotations?.[0].anchor?.entryRevision).toBe(8);
  });

  it("preserves metadata-only revisions and unchanged entry identities", () => {
    const doc = docWithText("Keep this passage");
    const previous = projectWithDoc(doc, 3);
    const priorEntry = previous.entries[0];
    const metadataOnly = {
      ...previous,
      entries: [{ ...priorEntry, title: "Renamed", contentRevision: 90 }],
    };

    const updated = withCommentRevisions(previous, metadataOnly);
    const unchanged = withCommentRevisions(previous, {
      ...previous,
      revision: 2,
    });

    expect(updated.entries[0].title).toBe("Renamed");
    expect(updated.entries[0].contentRevision).toBe(3);
    expect(unchanged.entries[0]).toBe(priorEntry);
  });

  it("does not parse unrelated entries whose content object is unchanged", () => {
    const doc = docWithText("Keep this passage");
    const previous = projectWithDoc(doc, 3);
    let contentReads = 0;
    const content = new Proxy(previous.entries[0].content, {
      get(target, property, receiver) {
        contentReads += 1;
        return Reflect.get(target, property, receiver);
      },
    });
    const priorEntry = { ...previous.entries[0], content };
    const nextEntry = { ...priorEntry, title: "Renamed" };
    const prior = { ...previous, entries: [priorEntry] };
    const next = { ...previous, entries: [nextEntry] };

    const updated = withCommentRevisions(prior, next);

    expect(updated.entries[0].title).toBe("Renamed");
    expect(updated.entries[0].contentRevision).toBe(3);
    expect(contentReads).toBe(0);
  });

  it("does not advance a content revision for selection-only transactions", () => {
    const doc = docWithText("No content change");
    const previous = projectWithDoc(doc, 3);
    const { state, apply } = selectionTransaction(doc);
    const transaction = apply((tr) =>
      tr.setSelection(TextSelection.create(state.doc, 2)),
    );
    const next = projectWithDoc(transaction.doc, 999);

    const updated = withCommentRevisions(previous, next, {
      entryId,
      transaction,
    });

    expect(updated.entries[0].contentRevision).toBe(3);
  });

  it("retains annotations for deleted entries but detaches their passage", () => {
    const doc = docWithText("Removed passage");
    const anchor = createCommentAnchor(doc, 1, 1 + "Removed".length, 2)!;
    const anchored = { ...annotation(doc, anchor.from, anchor.to, "Removed"), anchor };
    const previous = projectWithDoc(doc, 2, [anchored]);
    const next: Project = {
      ...previous,
      order: [],
      entries: [],
    };

    const updated = withCommentRevisions(previous, next);

    expect(updated.annotations).toHaveLength(1);
    expect(updated.annotations?.[0].anchor?.status).toBe("detached");
    expect(updated.annotations?.[0].quote).toBe("Removed");
  });

  it("keeps an annotation already rebased to the new revision when no transaction is given", () => {
    const oldDoc = docWithText("Keep passage");
    const newDoc = docWithText("New. Keep passage");
    const rebased = annotation(newDoc, 6, 10, "Keep");
    const previous = projectWithDoc(oldDoc, 3);
    const next = projectWithDoc(newDoc, 4, [rebased]);

    const updated = withCommentRevisions(previous, next);

    expect(updated.annotations?.[0]).toBe(rebased);
    expect(updated.annotations?.[0].anchor?.status).toBe("attached");
    expect(resolveCommentAnchor(updated.annotations![0], newDoc)).toEqual({ from: 6, to: 10 });
  });

  it("still detaches a stale-revision or unresolvable annotation when no transaction is given", () => {
    const oldDoc = docWithText("Keep passage");
    const previous = projectWithDoc(oldDoc, 3);

    // A comment of the live section (revision 3): only the "!" is new.
    const staleRevision = {
      ...annotation(oldDoc, 1, 5, "Keep"),
      anchor: createCommentAnchor(oldDoc, 1, 5, 3)!,
    };
    const staleUpdated = withCommentRevisions(
      previous,
      projectWithDoc(docWithText("Keep passage!"), 4, [staleRevision]),
    );
    // C3: the words are all beside the one stretch that differs, so the comment stays on them.
    expect(staleUpdated.annotations?.[0].anchor).toMatchObject({ status: "attached", from: 1, to: 5, entryRevision: 4 });

    // Right revision, but the passage no longer exists in the new text.
    const unresolvable = annotation(oldDoc, 1, 5, "Keep");
    const unresolvableUpdated = withCommentRevisions(
      previous,
      projectWithDoc(docWithText("Changed passage"), 4, [unresolvable]),
    );
    expect(unresolvableUpdated.annotations?.[0].anchor?.status).toBe("detached");
  });

  // C3: a change with no editor transaction behind it (a restored version, Append fragment, Delete footnote).
  describe("restore and other changes without a transaction", () => {
    const paragraphs = (...texts: string[]) => schema.nodes.doc.create(null, texts.map((text) =>
      schema.nodes.paragraph.create(null, text ? schema.text(text) : null)));
    /** A comment on the `nth` place `words` stand in `doc`, stamped as of `revision`. */
    function on(doc: ProseMirrorNode, words: string, revision: number, nth = 0, id = words): Annotation {
      const found: number[] = [];
      doc.descendants((node, pos) => {
        if (!node.isText) return;
        for (let at = node.text!.indexOf(words); at >= 0; at = node.text!.indexOf(words, at + 1)) found.push(pos + at);
      });
      return { ...annotation(doc, found[nth], found[nth] + words.length, words), id, anchor: createCommentAnchor(doc, found[nth], found[nth] + words.length, revision)! };
    }
    /** Each comment as the app shows it: the words under it, or how it was let go. */
    const shown = (p: Project) => p.annotations!.map((a) => {
      const doc = schema.nodeFromJSON(p.entries[0].content);
      return a.anchor!.status === "attached"
        ? resolveCommentAnchor(a, doc) && a.anchor!.entryRevision === p.entries[0].contentRevision
          ? doc.textBetween(a.anchor!.from, a.anchor!.to, "\n") + "@" + a.anchor!.from : "unresolved"
        : a.anchor!.lost ? "lost" : "detached";
    });
    /** The next letter the writer types: it lets go of a comment whose stamp is not the section's. */
    function typed(p: Project): Project {
      const doc = schema.nodeFromJSON(p.entries[0].content);
      const transaction = EditorState.create({ doc }).tr.insertText("z", 1);
      return withCommentRevisions(p, { ...p, entries: [{ ...p.entries[0], content: transaction.doc.toJSON() }] }, { entryId, transaction });
    }
    const changed = (p: Project, doc: ProseMirrorNode) => withCommentRevisions(p, { ...p, entries: [{ ...p.entries[0], content: doc.toJSON() }] });

    it("keeps the comments of a restored version whose words are unchanged, also through the next letter", () => {
      // As useProjectActions.restoreVersion calls it: the version's own text, revision and comments.
      const versionDoc = paragraphs("Echo stays here.", "Old second line.");
      const version = projectWithDoc(versionDoc, 3, [on(versionDoc, "stays", 3)]);
      const current = projectWithDoc(paragraphs("Echo stays here.", "A new second line."), 7, []);

      const restored = withCommentRevisions(current, { ...version, revision: 9 });

      expect(shown(restored)).toEqual(["stays@6"]);
      expect(shown(typed(restored))).toEqual(["stays@7"]);
    });

    it("restamps the comments of a version whose text is the live text at an older revision", () => {
      const doc = paragraphs("Echo stays here.");
      const version = projectWithDoc(doc, 3, [on(doc, "stays", 3)]);

      const restored = withCommentRevisions(projectWithDoc(doc, 7, []), version);

      expect(restored.entries[0].contentRevision).toBe(7);
      expect(shown(typed(restored))).toEqual(["stays@7"]);
    });

    it("leaves a lost comment of a restored version detached and not lost", () => {
      const versionDoc = paragraphs("Say now.");
      const lost = on(paragraphs("Say Echo now."), "Echo", 3);
      lost.anchor = { ...lost.anchor!, to: lost.anchor!.from, status: "detached", lost: true };

      const restored = withCommentRevisions(projectWithDoc(paragraphs("Say Echo now."), 7, []), projectWithDoc(versionDoc, 3, [lost]));

      expect(restored.annotations![0].anchor!.status).toBe("detached");
      expect("lost" in restored.annotations![0].anchor!).toBe(false);
    });

    it("keeps every comment when a fragment is appended", () => {
      const doc = paragraphs("Say Echo now and more.");
      const project = projectWithDoc(doc, 3, [on(doc, "Say", 3), on(doc, "Echo", 3), on(doc, "more", 3)]);

      const appended = changed(project, paragraphs("Say Echo now and more.", "A fragment, appended"));

      expect(shown(appended)).toEqual(["Say@1", "Echo@5", "more@18"]);
      expect(shown(typed(appended))).toEqual(["Say@2", "Echo@6", "more@19"]);
    });

    it("keeps a comment on the section's last sentence when what is appended ends the same way", () => {
      const doc = paragraphs("Say Echo now.");
      const project = projectWithDoc(doc, 3, [on(doc, "Echo now.", 3)]);

      const appended = changed(project, paragraphs("Say Echo now.", "Another line."));

      expect(shown(appended)).toEqual(["Echo now.@5"]);
    });

    it("lets go of a comment on the last line when the older version ends in two of it, and of none when a copy is appended", () => {
      // The first "Row on." was deleted: the comment is on what was the second.
      const doc = paragraphs("The sea.", "Row on.");
      const project = projectWithDoc(doc, 5, [on(doc, "sea", 5), on(doc, "Row on.", 5)]);
      const two = paragraphs("The sea.", "Row on.", "Row on.");

      const restored = withCommentRevisions(project, { ...project, entries: [{ ...project.entries[0], contentRevision: 3, content: two.toJSON() }] });

      expect(shown(restored)).toEqual(["sea@5", "detached"]);
      expect(shown(changed(project, two))).toEqual(["sea@5", "Row on.@11"]);

      // Another last line: the full stop they share lets go of nothing.
      const more = withCommentRevisions(project, { ...project, entries: [{ ...project.entries[0], contentRevision: 3, content: paragraphs("The sea.", "Row on.", "Home again.").toJSON() }] });
      expect(shown(more)).toEqual(["sea@5", "Row on.@11"]);
    });

    it("moves a comment behind a deleted footnote marker along with its words", () => {
      const note = schema.nodes.footnoteReference.create({ id: "n" });
      const doc = schema.nodes.doc.create(null, [schema.nodes.paragraph.create(null, [schema.text("Say Echo now"), note, schema.text(" and Kelp.")])]);
      const project = projectWithDoc(doc, 3, [on(doc, "Echo", 3), on(doc, "Kelp", 3)]);

      const after = changed(project, paragraphs("Say Echo now and Kelp."));

      expect(shown(after)).toEqual(["Echo@5", "Kelp@18"]);
    });

    it("lets go of a comment that touches the part equal letters leave uncertain, and of no other", () => {
      // "ab " went: any of the three could be the one.
      const doc = paragraphs("Go: ab ab ab. End");
      const project = projectWithDoc(doc, 3, [
        on(doc, "Go:", 3), on(doc, "Go: ", 3), on(doc, "ab", 3, 0, "first"), on(doc, "ab", 3, 1, "second"), on(doc, "ab", 3, 2, "third"), on(doc, ". End", 3),
      ]);

      const after = changed(project, paragraphs("Go: ab ab. End"));

      expect(shown(after)).toEqual(["Go:@1", "detached", "detached", "detached", "detached", ". End@10"]);
    });

    it("drops the spot of a lost comment that nothing carried", () => {
      const doc = paragraphs("Say now.");
      const lost = on(paragraphs("Say Echo now."), "Echo", 3);
      lost.anchor = { ...lost.anchor!, to: lost.anchor!.from, status: "detached", lost: true };

      const after = changed(projectWithDoc(doc, 3, [lost]), paragraphs("Say now.", "More."));

      expect("lost" in after.annotations![0].anchor!).toBe(false);
    });
  });

  // D2 durability fixture: two comments on the same phrase and one across an emoji/ZWJ sequence.
  describe("synthetic beta project anchors", () => {
    const fx = betaFixture as unknown as { ids: { sec1: string }; initial: Project };
    const sec1 = fx.initial.entries.find((e) => e.id === fx.ids.sec1)!;
    const attached = (fx.initial.annotations ?? []).filter((a) => a.anchor?.status === "attached");

    it("moves duplicate and Unicode anchors together when text is inserted before them", () => {
      const doc = schema.nodeFromJSON(sec1.content);
      const { apply } = selectionTransaction(doc as never);
      const transaction = apply((tr) => tr.insertText("Added ", 1));
      const mapped = mapCommentAnchors(attached, fx.ids.sec1, transaction, sec1.contentRevision! + 1);
      expect(mapped.map((a) => a.anchor!.status)).toEqual(["attached", "attached", "attached"]);
      attached.forEach((original, index) => {
        const range = resolveCommentAnchor(mapped[index], transaction.doc);
        expect(range, original.id).toEqual({ from: original.anchor!.from + 6, to: original.anchor!.to + 6 });
        expect(transaction.doc.textBetween(range!.from, range!.to, "\n")).toBe(original.quote);
      });
    });

    it("detaches only the duplicate whose text was deleted and keeps the other and the Unicode one attached", () => {
      const doc = schema.nodeFromJSON(sec1.content);
      const second = attached[1].anchor!;
      const { apply } = selectionTransaction(doc as never);
      const transaction = apply((tr) => tr.delete(second.from, second.to));
      const mapped = mapCommentAnchors(attached, fx.ids.sec1, transaction, sec1.contentRevision! + 1);
      const byId = Object.fromEntries(mapped.map((a) => [a.id, a]));
      expect(byId["c-dup-1"].anchor!.status).toBe("attached");
      expect(byId["c-dup-2"].anchor!.status).toBe("detached");
      expect(byId["c-unicode"].anchor!.status).toBe("attached");
      expect(transaction.doc.textBetween(
        resolveCommentAnchor(byId["c-unicode"], transaction.doc)!.from,
        resolveCommentAnchor(byId["c-unicode"], transaction.doc)!.to, "\n")).toBe(attached[2].quote);
    });
  });
});

// OW-1: in the normal view the editor adds an empty last paragraph (TrailingNode) to a section whose last block is
// not a paragraph, on its first transaction, and saves it only with the first real edit. That edit keeps comments.
describe("OW-1: the first edit in a section ending in a table, list, heading or rule", () => {
  const para = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
  const cellOf = (text: string): JSONContent => ({ type: "tableCell", content: [para(text)] });
  const LAST: Record<string, { block: JSONContent; words?: string }> = {
    table: { block: { type: "table", content: [{ type: "tableRow", content: [cellOf("alpha"), cellOf("beta")] }, { type: "tableRow", content: [cellOf("gamma"), cellOf("delta")] }] }, words: "delta" },
    "bullet list": { block: { type: "bulletList", content: [{ type: "listItem", content: [para("last item")] }] }, words: "item" },
    heading: { block: { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Last heading" }] }, words: "heading" },
    rule: { block: { type: "horizontalRule" } },
  };
  const editors: Editor[] = [];
  afterEach(() => { for (const e of editors.splice(0)) e.destroy(); });

  function posIn(doc: ProseMirrorNode, words: string) {
    let at = -1;
    doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text!.includes(words)) at = pos + n.text!.indexOf(words); });
    return at;
  }
  /** A section saved as `content`, its comments, and an editor with the app's document plugins (TrailingNode included). */
  function open(content: JSONContent, quotes: string[], madeInEditor = false) {
    const editor = new Editor({ element: null, extensions: documentExtensions({ smart: true }), content });
    editors.push(editor);
    editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
    const edits: Transaction[] = [];
    // As useSectionEditor's onUpdate outside the mode: only a root transaction that changed the document is handed on.
    editor.on("update", ({ transaction }) => { if (transaction.docChanged) edits.push(transaction); });
    const comments = () => {
      // A comment made in the app takes its anchor from the editor's document (after its first transaction).
      const source = madeInEditor ? editor.state.doc : editor.schema.nodeFromJSON(content);
      return quotes.map((quote, i): Annotation => {
        const from = posIn(source, quote);
        return { id: `c${i}`, entryId, quote, text: "Check", resolved: false, createdAt: stamp, kind: "comment",
          anchor: createCommentAnchor(source, from, from + quote.length, 4)! };
      });
    };
    const previous = (annotations: Annotation[]): Project => ({
      id: "p1", title: "OW-1", createdAt: stamp, updatedAt: stamp, revision: 1, order: [entryId],
      entries: [{ id: entryId, kind: "section", title: "One", content, contentRevision: 4, text: "", updatedAt: stamp, origin: null }],
      annotations,
    } as Project);
    /** The edit as the app hands it on: the editor's JSON after it, with the update's root transaction. */
    const save = (prior: Project) => {
      expect(edits.length).toBe(1);
      const next = { ...prior, entries: [{ ...prior.entries[0], content: editor.getJSON() }] };
      const result = withCommentRevisions(prior, next, { entryId, transaction: edits[0] });
      return { result, anchors: result.annotations!.map((a) => ({ status: a.anchor!.status, text: editor.state.doc.textBetween(a.anchor!.from, a.anchor!.to, "\n") })) };
    };
    return { editor, edits, comments, previous, save };
  }
  const click = (editor: Editor) => editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1)));

  for (const [kind, { block, words }] of Object.entries(LAST)) {
    const content: JSONContent = { type: "doc", content: [para("Intro one."), para("After this comes the note."), block] };
    const quotes = words ? ["note", words] : ["note"];
    const kept = quotes.map((text) => ({ status: "attached", text }));

    it(`${kind}: click then type keeps every comment, on its words`, () => {
      const s = open(content, quotes);
      const prior = s.previous(s.comments());
      click(s.editor);
      expect(s.edits.length, "a click hands nothing on").toBe(0);
      expect(s.editor.state.doc.lastChild!.type.name).toBe("paragraph");
      s.editor.view.dispatch(s.editor.state.tr.insertText("Z", 1));
      const { result, anchors } = s.save(prior);
      expect(anchors).toEqual(kept);
      expect(result.entries[0].contentRevision).toBe(5);
      expect(result.annotations!.every((a) => a.anchor!.entryRevision === 5)).toBe(true);
    });

    it(`${kind}: type at once (the paragraph comes with the edit) keeps every comment`, () => {
      const s = open(content, quotes);
      const prior = s.previous(s.comments());
      s.editor.view.dispatch(s.editor.state.tr.insertText("Z", 1));
      expect(s.edits[0].doc.eq(s.editor.state.doc), "the root transaction ends before the paragraph").toBe(false);
      expect(s.save(prior).anchors).toEqual(kept);
    });

    it(`${kind}: a comment made in the editor (its context taken with the paragraph) is kept`, () => {
      const s = open(content, quotes, true);
      click(s.editor);
      const prior = s.previous(s.comments());
      s.editor.view.dispatch(s.editor.state.tr.insertText("Z", 1));
      expect(s.save(prior).anchors).toEqual(kept);
    });

    it(`${kind}: a comment made in the editor, before that paragraph is saved, is found in both documents and outlives a split`, () => {
      const s = open(content, quotes, true);
      click(s.editor);
      const prior = s.previous(s.comments());
      const saved = s.editor.schema.nodeFromJSON(content);
      for (const a of prior.annotations!) for (const doc of [saved, s.editor.state.doc]) expect(resolveCommentAnchor(a, doc)).not.toBeNull();
      const split = withCommentRevisions(prior, splitEntry(prior, entryId, 1 + "Intro".length, "New"));
      expect(split.annotations!.map((a) => a.anchor!.status)).toEqual(quotes.map(() => "attached"));
    });

    it(`${kind}: in Scroll through sections the first letter keeps a comment made in the editor`, () => {
      const s = open(content, quotes, true);
      holdOnMount(s.editor);
      const prior = s.previous(s.comments());
      const held = heldRepair(s.editor)!;
      const tr = s.editor.state.tr.insertText("Z", 1);
      s.editor.view.dispatch(tr);
      const next = { ...prior, entries: [{ ...prior.entries[0], content: s.editor.getJSON() }] };
      const { annotations } = withCommentRevisions(prior, next, { entryId, transaction: composeHeld(held, [tr], s.editor.state.doc) });
      expect(annotations!.map((a) => ({ status: a.anchor!.status, text: s.editor.state.doc.textBetween(a.anchor!.from, a.anchor!.to) }))).toEqual(kept);
    });

    it(`${kind}: a comment whose own words are typed over still detaches; the others stay`, () => {
      const s = open(content, quotes);
      const prior = s.previous(s.comments());
      click(s.editor);
      const at = posIn(s.editor.state.doc, "note");
      s.editor.view.dispatch(s.editor.state.tr.insertText("word", at, at + 4));
      const { anchors } = s.save(prior);
      expect(anchors[0].status).toBe("detached");
      expect(anchors.slice(1)).toEqual(kept.slice(1));
    });
  }

  it("an edit that starts from anything but the saved document and its empty last paragraph still detaches", () => {
    const content: JSONContent = { type: "doc", content: [para("Intro one."), para("After this comes the note."), LAST.table.block] };
    const s = open(content, ["note"]);
    const prior = s.previous(s.comments());
    click(s.editor);
    s.editor.view.dispatch(s.editor.state.tr.insertText("Z", 1));
    // The saved document was changed elsewhere meanwhile (a word added): the edit no longer starts from it.
    const changed = JSON.parse(JSON.stringify(content).replace("Intro one.", "Intro one, more."));
    const elsewhere = { ...prior, entries: [{ ...prior.entries[0], content: changed }] };
    expect(s.save(elsewhere).anchors[0].status).toBe("detached");
  });

  it("OW-4: a section saved ending in a paragraph keeps its comments when the edit turns its last paragraph into a heading", () => {
    const content: JSONContent = { type: "doc", content: [para("Intro one."), para("After this comes the note."), para("The very end.")] };
    const s = open(content, ["note"]);
    const prior = s.previous(s.comments());
    click(s.editor);
    const last = s.editor.state.doc.content.size - 2;
    s.editor.view.dispatch(s.editor.state.tr.setBlockType(last, last, s.editor.schema.nodes.heading, { level: 2 }));
    expect(s.editor.state.doc.lastChild!.type.name, "TrailingNode added its paragraph to the edit").toBe("paragraph");
    expect(s.save(prior).anchors[0]).toEqual({ status: "attached", text: "note" });
  });

  it("a section ending in a paragraph takes today's exact path (the paragraph is never added)", () => {
    const content: JSONContent = { type: "doc", content: [para("Intro one."), para("After this comes the note."), para("The very end.")] };
    const s = open(content, ["note", "end"]);
    const prior = s.previous(s.comments());
    click(s.editor);
    s.editor.view.dispatch(s.editor.state.tr.insertText("Z", 1));
    expect(s.edits[0].before.eq(s.editor.schema.nodeFromJSON(content))).toBe(true);
    expect(s.edits[0].doc.eq(s.editor.state.doc)).toBe(true);
    expect(s.save(prior).anchors).toEqual([{ status: "attached", text: "note" }, { status: "attached", text: "end" }]);
  });
  describe("OW-4: an edit that turns the last paragraph into a heading, list or quote", () => {
    const content: JSONContent = { type: "doc", content: [para("Intro one."), para("After this comes the note."), para("The very end.")] };
    const quotes = ["note", "very end"];
    type Chain = ReturnType<Editor["chain"]>;
    const ROUTES: Record<string, { run: (c: Chain) => Chain; block: string }> = {
      heading: { run: (c) => c.toggleHeading({ level: 2 }), block: "heading" },
      "bullet list": { run: (c) => c.toggleBulletList(), block: "bulletList" },
      "numbered list": { run: (c) => c.toggleOrderedList(), block: "orderedList" },
      quote: { run: (c) => c.toggleBlockquote(), block: "blockquote" },
    };
    /** Hands on the latest edit as the app does and returns the next saved project. */
    function hand(s: ReturnType<typeof open>, prior: Project): Project {
      const next = { ...prior, entries: [{ ...prior.entries[0], content: s.editor.getJSON() }] };
      return withCommentRevisions(prior, next, { entryId, transaction: s.edits.at(-1)! });
    }
    /** Each comment: its status, its stored quote, and the words its anchor covers in the editor now. */
    const read = (s: ReturnType<typeof open>, project: Project) =>
      project.annotations!.map((a) => ({ status: a.anchor!.status, quote: a.quote,
        text: s.editor.state.doc.textBetween(a.anchor!.from, a.anchor!.to, "\\n") }));
    const kept = quotes.map((q) => ({ status: "attached", quote: q, text: q }));

    for (const [name, route] of Object.entries(ROUTES)) {
      it(`${name}: comments stay on their own words through the change, its Undo and its Redo`, () => {
        const s = open(content, quotes);
        let project = s.previous(s.comments());
        s.editor.commands.setTextSelection(posIn(s.editor.state.doc, "very"));
        expect(route.run(s.editor.chain()).run()).toBe(true);
        const types = s.editor.state.doc.content.content.map((n) => n.type.name);
        expect(types.slice(-2), "the last block changed and TrailingNode added its paragraph to the same edit").toEqual([route.block, "paragraph"]);
        expect(s.edits.length).toBe(1);
        expect(s.edits[0].doc.eq(s.editor.state.doc), "the root transaction ends before the paragraph").toBe(false);
        project = hand(s, project);
        expect(read(s, project), "after the change").toEqual(kept);
        expect(project.entries[0].contentRevision).toBe(5);
        expect(s.editor.commands.undo()).toBe(true);
        expect(s.edits.length).toBe(2);
        project = hand(s, project);
        expect(read(s, project), "after Undo").toEqual(kept);
        expect(s.editor.commands.redo()).toBe(true);
        expect(s.edits.length).toBe(3);
        project = hand(s, project);
        expect(read(s, project), "after Redo").toEqual(kept);
        s.editor.view.dispatch(s.editor.state.tr.insertText("Z", 1));
        project = hand(s, project);
        expect(read(s, project), "through the next typed edit").toEqual(kept);
      });

      it(`${name}: a comment whose own words go in the same edit still detaches; the other stays`, () => {
        const s = open(content, quotes);
        const prior = s.previous(s.comments());
        const at = posIn(s.editor.state.doc, "very end");
        s.editor.commands.setTextSelection({ from: at, to: at + "very end".length });
        expect(route.run(s.editor.chain().deleteSelection()).run()).toBe(true);
        expect(s.editor.state.doc.content.content.map((n) => n.type.name).slice(-2)).toEqual([route.block, "paragraph"]);
        const project = hand(s, prior);
        const [note, end] = project.annotations!;
        expect(note.anchor!.status).toBe("attached");
        expect(s.editor.state.doc.textBetween(note.anchor!.from, note.anchor!.to)).toBe("note");
        expect(end.anchor!.status).toBe("detached");
      });
    }

    it("deleting the empty last line after a table changes nothing that is saved, and the comments stay", () => {
      const tableEnding: JSONContent = { type: "doc", content: [para("After this comes the note."), LAST.table.block, { type: "paragraph" }] };
      const s = open(tableEnding, ["note", "delta"]);
      const size = s.editor.state.doc.content.size;
      s.editor.view.dispatch(s.editor.state.tr.delete(size - 2, size));
      // TrailingNode puts the line straight back in the same batch: the document is unchanged, so no edit is handed on.
      expect(s.edits.length).toBe(0);
      expect(s.editor.state.doc.eq(s.editor.schema.nodeFromJSON(tableEnding))).toBe(true);
    });
  });
});
