import type { Fragment, Node as ProseMirrorNode } from "@tiptap/pm/model";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { StepMap } from "@tiptap/pm/transform";
import { getSchema, type JSONContent } from "@tiptap/core";
import type { Annotation, CommentAnchor, Entry, Project } from "../model";
import { documentExtensions } from "./extensions";
import { isBlockQuote } from "../research/quoteText";
import { mapAt, mapPieces, mapSpan, putBack, type PutBack, type Span } from "./commentMapping";
import { carryMemory, forget, forgetEntry, hasRoom, isLeftOf, longer, owed, places, recall, remember } from "./commentMemory";
import { comeBack, written } from "./commentReattach";
import { wholeText } from "../wholeText";

const CONTEXT_LENGTH = 48;
const documentSchema = getSchema(documentExtensions());

function isValidRange(doc: ProseMirrorNode, from: number, to: number) {
  return (
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= 0 &&
    to > from &&
    to <= doc.content.size
  );
}

function context(doc: ProseMirrorNode, from: number, to: number) {
  return {
    prefix: wholeText(doc
      .textBetween(Math.max(0, from - CONTEXT_LENGTH), from, "\n")
      .slice(-CONTEXT_LENGTH)),
    suffix: wholeText(doc
      .textBetween(to, Math.min(doc.content.size, to + CONTEXT_LENGTH), "\n")
      .slice(0, CONTEXT_LENGTH)),
  };
}

function hasCurrentContext(
  anchor: CommentAnchor,
  doc: ProseMirrorNode,
): boolean {
  const current = context(doc, anchor.from, anchor.to);
  // The editor's empty last paragraph (TrailingNode) is not saved until the next edit: its line break is no difference.
  const end = (suffix: string) => suffix.replace(/\n$/, "");
  return anchor.prefix === current.prefix && end(anchor.suffix) === end(current.suffix);
}

export function createCommentAnchor(
  doc: ProseMirrorNode,
  from: number,
  to: number,
  entryRevision: number,
): CommentAnchor | null {
  if (
    !isValidRange(doc, from, to) ||
    !Number.isSafeInteger(entryRevision) ||
    entryRevision < 0
  )
    return null;
  const text = doc.textBetween(from, to, "\n");
  return text ? attachedAnchor(doc, from, to, entryRevision) : null;
}

/** The anchor of a range known to hold words. */
function attachedAnchor(doc: ProseMirrorNode, from: number, to: number, entryRevision: number): CommentAnchor {
  return {
    version: 1,
    from,
    to,
    entryRevision,
    ...context(doc, from, to),
    status: "attached",
  };
}

export function resolveCommentAnchor(
  annotation: Annotation,
  doc: ProseMirrorNode,
): { from: number; to: number } | null {
  const anchor = annotation.anchor;
  if (
    !anchor ||
    anchor.version !== 1 ||
    anchor.status !== "attached" ||
    !isValidRange(doc, anchor.from, anchor.to) ||
    !hasCurrentContext(anchor, doc)
  )
    return null;
  const text = doc.textBetween(anchor.from, anchor.to, "\n");
  if (!text || text !== annotation.quote) return null;
  return { from: anchor.from, to: anchor.to };
}

type TextStream = { text: string; boundaries: number[] };
const streamsOf = new WeakMap<ProseMirrorNode, TextStream[]>(); // many comments are looked for in one document

function appendText(stream: TextStream, text: string, from: number) {
  for (let index = 0; index < text.length; index += 1) {
    stream.text += text[index];
    stream.boundaries.push(from + index + 1);
  }
}

function textStreams(doc: ProseMirrorNode): TextStream[] {
  const known = streamsOf.get(doc);
  if (known) return known;
  const streams: TextStream[] = [];
  streamsOf.set(doc, streams);
  let priorBlockLastRun: TextStream | undefined;
  let priorBlockHadAtom = false;
  doc.descendants((block, blockPos) => {
    if (!block.isTextblock) return;
    const runs: TextStream[] = [];
    let run: TextStream | undefined;
    let hadAtom = false;
    const startRun = (position: number) => {
      run = { text: "", boundaries: [position] };
      runs.push(run);
    };
    block.descendants((node, pos) => {
      const position = blockPos + 1 + pos;
      if (node.isText) {
        const value = node.text ?? "";
        if (!run) startRun(position);
        appendText(run!, value, position);
      } else if (node.isInline && node.isLeaf) {
        // Unknown inline atoms are hard boundaries: legacy text cannot safely
        // be assumed to have included or excluded their rendered content.
        hadAtom = true;
        run = undefined;
      }
    });

    if (runs.length) {
      if (
        priorBlockLastRun &&
        !priorBlockHadAtom &&
        !hadAtom &&
        runs.length > 0
      ) {
        const first = runs.shift()!;
        priorBlockLastRun.text += "\n" + first.text;
        priorBlockLastRun.boundaries.push(first.boundaries[0]);
        priorBlockLastRun.boundaries.push(...first.boundaries.slice(1));
        streams.push(...runs);
      } else {
        streams.push(...runs);
      }
      priorBlockLastRun = runs.at(-1) ?? streams.at(-1);
    } else {
      priorBlockLastRun = undefined;
    }
    priorBlockHadAtom = hadAtom;
    return false;
  });
  return streams;
}

/** The words `quote` where they start at `at`, and nowhere else. */
export function matchAt(doc: ProseMirrorNode, at: number, quote: string): Span | null {
  if (!quote) return null;
  for (const { text, boundaries } of textStreams(doc)) {
    if (at < boundaries[0] || at > boundaries[boundaries.length - 1]) continue;
    const start = boundaries.indexOf(at);
    const to = start >= 0 && text.startsWith(quote, start) ? boundaries[start + quote.length] : undefined;
    if (to !== undefined && to > at) return { from: at, to };
  }
  return null;
}

export function matchingRanges(doc: ProseMirrorNode, quote: string) {
  if (!quote) return []; // K7.4: indexOf("", n) never ends
  const matches: { from: number; to: number }[] = [];
  for (const stream of textStreams(doc)) {
    let cursor = 0;
    while ((cursor = stream.text.indexOf(quote, cursor)) >= 0) {
      const from = stream.boundaries[cursor];
      const to = stream.boundaries[cursor + quote.length];
      if (from !== undefined && to !== undefined && to > from)
        matches.push({ from, to });
      cursor += 1;
    }
  }
  return matches;
}

export function migrateLegacyCommentAnchor(
  annotation: Annotation,
  doc: ProseMirrorNode,
  entryRevision: number,
): Annotation {
  if (annotation.anchor) return annotation;
  if (!annotation.quote) {
    return {
      ...annotation,
      anchor: {
        version: 1,
        from: 0,
        to: 0,
        entryRevision,
        prefix: "",
        suffix: "",
        status: "detached",
      },
    };
  }
  const matches = matchingRanges(doc, annotation.quote);
  if (matches.length !== 1) {
    return {
      ...annotation,
      anchor: {
        version: 1,
        from: 0,
        to: 0,
        entryRevision,
        prefix: "",
        suffix: "",
        status: matches.length > 1 ? "ambiguous" : "detached",
      },
    };
  }
  const anchor = createCommentAnchor(
    doc,
    matches[0].from,
    matches[0].to,
    entryRevision,
  );
  return anchor
    ? { ...annotation, anchor }
    : {
        ...annotation,
        anchor: {
          version: 1,
          from: 0,
          to: 0,
          entryRevision,
          prefix: "",
          suffix: "",
          status: "detached",
        },
      };
}

/** An anchor whose lost spot nothing carried through a change: the spot is not trusted (K7.3). The key goes, never `false`. */
export function withoutLost(anchor: CommentAnchor): CommentAnchor {
  const { lost: _untrusted, ...rest } = anchor;
  return rest;
}

/**
 * From the first to the last letter a comment still has of its own (`pieces`: what of it was not deleted). Null when
 * only spaces or paragraph breaks of it are left, whatever the change put between them.
 */
export function wordsLeft(doc: ProseMirrorNode, pieces: Span[], quote: string): Span | null {
  const word = /\S/.test(quote) ? /\S/ : /\s/;
  let left: Span | null = null;
  for (const piece of pieces) {
    if (!word.test(doc.textBetween(piece.from, piece.to, "\n"))) continue;
    doc.nodesBetween(piece.from, piece.to, (node, pos) => {
      if (node.isText) left = { from: left?.from ?? Math.max(pos, piece.from), to: Math.min(pos + node.nodeSize, piece.to) };
    });
  }
  return left;
}

/** What of a comment is left. Text put back (`back`) counts only when no words but the comment's own then stand between its ends. */
function piecesLeft(span: Span, quote: string, { mapping, doc }: Transaction, back: PutBack[]): ReturnType<typeof mapPieces> {
  const all = mapPieces(span, mapping, back);
  if (!back.length || "lost" in all) return all;
  const space = /\S/.test(quote) ? /\s/g : /\n/g;
  const length = (from: number, to: number) => doc.textBetween(from, to).replace(space, "").length;
  const pieces = all.filter((piece) => length(piece.from, piece.to)); // a space or a paragraph's edge may be left behind
  const own = pieces.reduce((sum, piece) => sum + length(piece.from, piece.to), 0);
  if (own && length(pieces[0].from, pieces[pieces.length - 1].to) === own) return pieces;
  const stayed = mapPieces(span, mapping);
  return "lost" in stayed ? { lost: true, at: mapAt(span.from, mapping, back) } : stayed;
}

export function mapCommentAnchors(
  annotations: Annotation[],
  entryId: string,
  transaction: Transaction,
  nextEntryRevision: number,
  // OW-1: the editor's document before the edit, when the mapping starts from the saved one instead (a comment made
  // in the editor took its context there).
  madeIn?: ProseMirrorNode,
  // C1: whose comments these are, for the memory of whole comments (K7.2). Without it nothing is remembered.
  projectId?: string,
): Annotation[] {
  if (!transaction.docChanged) return annotations;
  const { mapping, before, doc } = transaction;
  const back = putBack(transaction); // once for the change, not once for each comment
  const undone = (transaction.getMeta("history$") as { redo: boolean } | undefined)?.redo === false; // the key of ProseMirror's history
  // The comments that had lost words before this change: only those can get words back from it.
  const earlier = new Set<string>();
  if (projectId) {
    const lost = new Set<string>();
    for (const annotation of annotations) {
      // K7.5: a comment that has gone along to another section has none of its words left here.
      if (annotation.entryId !== entryId) lost.add(annotation.id);
      const anchor = annotation.entryId === entryId ? annotation.anchor : undefined;
      if (!anchor) continue;
      if (anchor.lost && anchor.entryRevision === nextEntryRevision - 1) {
        lost.add(annotation.id);
        // Lost in an earlier session: remembered when a change reaches its spot, to count what goes beside it.
        if (hasRoom() && deletes(mapping, anchor.from)) remember(projectId, annotation, anchor.from, anchor.entryRevision);
      }
      const whole = recall(projectId, entryId, annotation.id);
      // K7.5: a comment moved within its section leaves the memory of its old place, where none of its words are left.
      if (whole && !anchor.lost && (whole.at < anchor.from - places(whole.quote) || whole.at > anchor.to)) lost.add(annotation.id);
      if (anchor.lost || (whole && whole.quote !== annotation.quote)) earlier.add(annotation.id);
    }
    carryMemory(projectId, entryId, mapping, nextEntryRevision, back, lost, transaction.docs, undone);
  }
  const lostAt = (annotation: Annotation, anchor: CommentAnchor, at: number): Annotation => ({
    ...annotation,
    anchor: { ...anchor, from: at, to: at, entryRevision: nextEntryRevision, status: "detached", lost: true },
  });
  const mapped = annotations.map((annotation): Annotation => {
    const anchor = annotation.anchor;
    if (annotation.entryId !== entryId || !anchor) return annotation;
    if (anchor.lost)
      return anchor.entryRevision === nextEntryRevision - 1 && anchor.from <= before.content.size
        ? lostAt(annotation, anchor, mapAt(anchor.from, mapping, back))
        : { ...annotation, anchor: withoutLost(anchor) };
    if (anchor.status !== "attached") return annotation;
    if (
      anchor.version !== 1 ||
      anchor.entryRevision !== nextEntryRevision - 1 ||
      !isValidRange(before, anchor.from, anchor.to) ||
      !(hasCurrentContext(anchor, before) || (madeIn && hasCurrentContext(anchor, madeIn))) ||
      before.textBetween(anchor.from, anchor.to, "\n") !== annotation.quote
    ) {
      return {
        ...annotation,
        anchor: {
          ...anchor,
          entryRevision: nextEntryRevision,
          status: "detached",
        },
      };
    }

    const pieces = piecesLeft(anchor, annotation.quote, transaction, back);
    const spot = () => mapAt(anchor.from, mapping, back);
    // A paragraph that moved took its own text along: nothing of it is owed back.
    const note = (projectId: string, left = "") => {
      const whole = recall(projectId, entryId, annotation.id)?.quote;
      // Written in since: those words are no longer the ones to bring back.
      if (whole !== undefined && !isLeftOf(annotation.quote, whole) && !(left && isLeftOf(left, whole))) forget(projectId, entryId, annotation.id);
      remember(projectId, annotation, spot(), undefined, spot() === mapAt(anchor.from, mapping) ? owed(anchor.from, mapping) : undefined, before.content.size + longer(mapping, undone));
    };
    if ("lost" in pieces) {
      if (projectId) note(projectId);
      return lostAt(annotation, anchor, pieces.at);
    }
    let from = pieces[0].from;
    let to = pieces[pieces.length - 1].to;
    let quote = doc.textBetween(from, to, "\n");
    if (quote !== annotation.quote) {
      if (projectId) note(projectId, quote);
      const left = wordsLeft(doc, pieces, annotation.quote);
      if (!left) return lostAt(annotation, anchor, spot());
      ({ from, to } = left);
      quote = doc.textBetween(from, to, "\n");
      if (projectId && recall(projectId, entryId, annotation.id)?.quote === quote) forget(projectId, entryId, annotation.id);
    }
    return { ...annotation, quote, anchor: attachedAnchor(doc, from, to, nextEntryRevision) };
  });
  if (!projectId) return mapped;
  let put: Span[] | undefined;
  const changes = () => (put ??= written(transaction)); // once, and only when a comment has a memory
  return mapped.map((annotation) =>
    annotation.entryId === entryId && earlier.has(annotation.id) ? comeBack(projectId, annotation, doc, nextEntryRevision, changes, undone) : annotation);
}

/** Whether the change deletes anything that reaches `at`. */
function deletes(mapping: Transaction["mapping"], at: number): boolean {
  return mapping.maps.some((map) => {
    let hit = false;
    map.forEach((from, to) => void (hit ||= from <= at && at <= to && to > from));
    at = map.map(at, -1);
    return hit;
  });
}

/**
 * For a change with no transaction: the one stretch that differs, as a map of what moved. Equal letters can let it
 * stand in more than one place; `unsure` is then all it can cover, and no comment there can be told from its twin (K7).
 */
export function stretchOf(was: Fragment, now: Fragment, at = 0) {
  const from = was.findDiffStart(now, at);
  if (from === null) return null;
  const end = was.findDiffEnd(now, at + was.size, at + now.size)!;
  const extra = Math.max(0, from - Math.min(end.a, end.b));
  return {
    map: new StepMap([from, end.a + extra - from, end.b + extra - from]),
    unsure: extra ? { from: from - extra, to: end.a + extra } : null,
  };
}

export const touches = (span: Span, part: Span | null | undefined): boolean => !!part && span.from < part.to && span.to > part.from;

/** Where `span` of `was` stands in `now`, when all its words are beside the stretch that differs; else null. */
export function besideChange(span: Span, was: ProseMirrorNode, now: ProseMirrorNode, stretch = stretchOf(was.content, now.content)): Span | null {
  if (!stretch) return span;
  if (touches(span, stretch.unsure)) return null;
  const moved = mapSpan(span, stretch.map);
  return "lost" in moved || now.textBetween(moved.from, moved.to, "\n") !== was.textBetween(span.from, span.to, "\n") ? null : moved;
}

export function readEntryDocument(
  entry: Entry,
  schema = documentSchema,
): ProseMirrorNode | null {
  try {
    return schema.nodeFromJSON(entry.content);
  } catch {
    return null;
  }
}

function detachedAnnotation(annotation: Annotation, entryRevision: number) {
  if (!annotation.quote && !annotation.anchor) return annotation;
  return {
    ...annotation,
    anchor: {
      ...(annotation.anchor ? withoutLost(annotation.anchor) : {
        version: 1 as const,
        from: 0,
        to: 0,
        prefix: "",
        suffix: "",
      }),
      entryRevision,
      status: "detached" as const,
    },
  };
}

/**
 * A comment of a section changed without a transaction: a restored version or passage, Append fragment, Delete
 * footnote. One that split, merge or a passage restore has already placed is kept. One of the text that was there
 * moves with its words. One that came with the new text (a restored version's own) is where its words are. Any other
 * lets go, also of a lost spot: nothing carried it (K7.3).
 */
function unmapped(annotation: Annotation, was: ProseMirrorNode | null, now: ProseMirrorNode | null, revision: number, stretch: ReturnType<typeof stretchOf>): Annotation {
  const { anchor } = annotation;
  if (anchor?.entryRevision === revision + 1 && (anchor.lost || (now && resolveCommentAnchor(annotation, now)))) return annotation;
  const there = was && anchor?.entryRevision === revision ? resolveCommentAnchor(annotation, was) : null;
  const span = now && (there ? besideChange(there, was!, now, stretch) : resolveCommentAnchor(annotation, now));
  const placed = span && createCommentAnchor(now!, span.from, span.to, revision + 1);
  return placed ? { ...annotation, anchor: placed } : detachedAnnotation(annotation, revision + 1);
}

function withEntryRevision(entry: Entry, revision: number) {
  const wasVersioned = entry.contentRevision !== undefined;
  if (!wasVersioned && revision === 0) return entry;
  if (entry.contentRevision === revision) return entry;
  return { ...entry, contentRevision: revision };
}

/**
 * OW-1: the editor adds an empty last paragraph to a document whose last block is not a paragraph (TrailingNode), on
 * its first transaction of any kind, and it is saved only with the next edit (OW-4: it also comes with an edit that
 * itself leaves a last block that is not a paragraph, such as a heading, list or quote made of the last paragraph).
 * When the edit's own transaction differs from the saved documents by exactly that paragraph, at its start, its end
 * or both, one transaction from `priorDoc` to `nextDoc` that adds it around the edit's own steps; otherwise undefined.
 */
function withTrailingParagraph(transaction: Transaction, priorDoc: ProseMirrorNode, nextDoc: ProseMirrorNode) {
  const paragraph = priorDoc.type.schema.nodes.paragraph;
  const tr = EditorState.create({ doc: priorDoc }).tr;
  const reach = (target: ProseMirrorNode) => {
    if (!tr.doc.eq(target) && tr.doc.lastChild?.type !== paragraph) tr.insert(tr.doc.content.size, paragraph.create());
    return tr.doc.eq(target);
  };
  if (!reach(transaction.before)) return undefined;
  for (const step of transaction.steps) if (tr.maybeStep(step).failed) return undefined;
  return tr.doc.eq(transaction.doc) && reach(nextDoc) ? tr : undefined;
}

/**
 * Reconcile content revisions and anchors at the immutable project mutation
 * boundary. Only an exact transaction from the prior entry document to the
 * next entry document is trusted to map positions; all other content changes
 * detach affected annotations conservatively.
 */
export function withCommentRevisions(
  previous: Project,
  next: Project,
  edit?: { entryId: string; transaction: Transaction },
): Project {
  let annotations = next.annotations;
  let annotationsChanged = false;
  const replace = (updated: Annotation[] | undefined) => {
    if (updated?.some((annotation, index) => annotation !== annotations![index])) {
      annotations = updated;
      annotationsChanged = true;
    }
  };
  const nextEntries = next.entries.map((candidate) => {
    const prior = previous.entries.find((entry) => entry.id === candidate.id);
    if (!prior) return candidate;

    const priorRevision = prior.contentRevision ?? 0;
    const transaction = edit?.entryId === candidate.id ? edit.transaction : undefined;
    if (prior.content === candidate.content && !transaction?.docChanged) {
      return withEntryRevision(candidate, priorRevision);
    }
    // Nodes are schema-bound. Parse both snapshots using the transaction's
    // schema when available; independently-created schema instances make
    // structurally identical ProseMirror nodes compare unequal.
    const comparisonSchema = transaction?.before.type.schema;
    const priorDoc = readEntryDocument(prior, comparisonSchema);
    const nextDoc = readEntryDocument(candidate, comparisonSchema);
    const exactTransaction =
      transaction &&
      priorDoc &&
      nextDoc &&
      transaction.before.eq(priorDoc) &&
      transaction.doc.eq(nextDoc);
    const mapping = exactTransaction
      ? transaction
      : transaction?.docChanged && priorDoc && nextDoc && !priorDoc.eq(nextDoc)
        ? withTrailingParagraph(transaction, priorDoc, nextDoc)
        : undefined;
    if (
      prior.content === candidate.content &&
      !mapping?.docChanged
    ) {
      return withEntryRevision(candidate, priorRevision);
    }
    if (
      priorDoc &&
      nextDoc &&
      priorDoc.eq(nextDoc) &&
      !mapping?.docChanged
    ) {
      // A restored version's comments carry the revision of their day: the same words, so the same places.
      replace(annotations?.map((annotation) =>
        annotation.entryId === candidate.id && annotation.anchor && annotation.anchor.entryRevision !== priorRevision &&
        resolveCommentAnchor(annotation, nextDoc)
          ? { ...annotation, anchor: { ...annotation.anchor, entryRevision: priorRevision } }
          : annotation));
      return withEntryRevision(candidate, priorRevision);
    }

    const nextRevision = priorRevision + 1;
    const versioned = { ...candidate, contentRevision: nextRevision };
    if (!annotations?.length) return versioned;

    let updated: Annotation[];
    if (mapping && priorDoc) {
      const prepared = annotations.map((annotation) =>
        annotation.entryId === candidate.id &&
        annotation.quote &&
        !annotation.anchor
          ? migrateLegacyCommentAnchor(annotation, priorDoc, priorRevision)
          : annotation,
      );
      updated = mapCommentAnchors(
        prepared,
        candidate.id,
        mapping,
        nextRevision,
        mapping === transaction ? undefined : transaction!.before,
        next.id,
      // K6.9: a comment that a rider has just put here is already of the coming revision and its text.
      ).map((updated, index) => {
        const rode = annotations![index];
        return rode.entryId === candidate.id && rode.anchor?.entryRevision === nextRevision && resolveCommentAnchor(rode, nextDoc!)
          ? rode : updated;
      });
    } else {
      forgetEntry(next.id, candidate.id); // no spot is carried through this change (K7.3)
      const stretch = priorDoc && nextDoc && stretchOf(priorDoc.content, nextDoc.content); // once, not once for each comment
      // Something was only added at the end: every word still stands where it stood. Not so when an older version (it has
      // its own revision) ends in two of a line: the live text can have lost the first of them.
      if (priorDoc && nextDoc && stretch?.unsure && nextDoc.content.size > priorDoc.content.size && nextDoc.content.cut(0, priorDoc.content.size).eq(priorDoc.content) &&
        (candidate.contentRevision === prior.contentRevision || !nextDoc.lastChild!.eq(priorDoc.lastChild!))) stretch.unsure = null;
      updated = annotations.map((annotation) =>
        annotation.entryId === candidate.id ? unmapped(annotation, priorDoc, nextDoc, priorRevision, stretch) : annotation);
    }
    replace(updated);
    return versioned;
  });

  const remainingIds = new Set(nextEntries.map((entry) => entry.id));
  if (annotations?.length) {
    const deleted = annotations.map((annotation) => {
      if (remainingIds.has(annotation.entryId)) return annotation;
      const prior = previous.entries.find((entry) => entry.id === annotation.entryId);
      return prior
        ? detachedAnnotation(annotation, prior.contentRevision ?? 0)
        : annotation;
    });
    if (deleted.some((annotation, index) => annotation !== annotations![index])) {
      annotations = deleted;
      annotationsChanged = true;
    }
  }

  const entriesChanged = nextEntries.some(
    (entry, index) => entry !== next.entries[index],
  );
  if (!entriesChanged && !annotationsChanged) return next;
  return {
    ...next,
    ...(entriesChanged ? { entries: nextEntries } : {}),
    ...(annotationsChanged ? { annotations } : {}),
  };
}

function inlineText(text: string): JSONContent[] {
  const pieces = text.split("\n");
  return pieces.flatMap((piece, index) => [
    ...(piece ? [{ type: "text", text: piece } satisfies JSONContent] : []),
    ...(index < pieces.length - 1 ? [{ type: "hardBreak" } satisfies JSONContent] : []),
  ]);
}

export function buildQuoteInsertion(
  note: { kind: string; text: string },
  footnoteId?: string,
): JSONContent[] {
  const text = note.text.trim();
  const reference = footnoteId
    ? [{ type: "footnoteReference", attrs: { id: footnoteId } } satisfies JSONContent]
    : [];
  if (note.kind !== "quote" || !isBlockQuote(text)) {
    return [
      { type: "text", text: note.kind === "quote" ? `“${text}”` : text },
      ...reference,
    ];
  }

  const paragraphs = text
    .split(/\n\s*\n/u)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const content: JSONContent[] = paragraphs.map((paragraph) => ({
    type: "paragraph",
    content: inlineText(paragraph),
  } satisfies JSONContent));
  if (!content.length) content.push({ type: "paragraph" });
  if (reference.length) {
    content[content.length - 1].content = [
      ...(content[content.length - 1].content ?? []),
      ...reference,
    ];
  }
  return [{ type: "blockquote", content }];
}
