import { getSchema } from "@tiptap/core";
import type { JSONContent } from "@tiptap/react";
import {
  createCommentAnchor,
  migrateLegacyCommentAnchor,
  resolveCommentAnchor,
  withoutLost,
} from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { entry, now, textOf, type Annotation, type Entry, type Project } from "../model";
import { addSectionEntry, groupOf } from "./groups";
import { savablePiece } from "./savablePiece";
import type { Mapping } from "@tiptap/pm/transform";

const schema = getSchema(documentExtensions());

function readSection(project: Project, id: string): Entry {
  const section = project.entries.find((item) => item.id === id);
  if (!section || section.kind !== "section" || !project.order.includes(id))
    throw new Error("Section was not found.");
  return section;
}

function readDocument(content: JSONContent) {
  return schema.nodeFromJSON(content);
}

function detached(annotation: Annotation, entryId: string, revision: number): Annotation {
  const { anchor, ...rest } = annotation;
  return anchor
    ? { ...rest, entryId, anchor: { ...withoutLost(anchor), entryRevision: revision, status: "detached" } }
    : { ...rest, entryId };
}

function rebased(
  annotation: Annotation,
  target: ReturnType<typeof readDocument>,
  from: number,
  to: number,
  entryId: string,
  revision: number,
): Annotation {
  const anchor = createCommentAnchor(target, from, to, revision);
  if (!anchor) return detached(annotation, entryId, revision);
  return {
    ...annotation,
    entryId,
    quote: target.textBetween(from, to, "\n"),
    anchor,
  };
}

function updatedAnnotationsForSplit(
  annotations: Annotation[],
  original: Entry,
  originalDoc: ReturnType<typeof readDocument>,
  firstDoc: ReturnType<typeof readDocument>,
  secondDoc: ReturnType<typeof readDocument>,
  firstMapping: Mapping,
  secondMapping: Mapping,
  splitAt: number,
  secondOffset: number,
  secondId: string,
): Annotation[] {
  const previousRevision = original.contentRevision ?? 0;
  // A split after the last word leaves the first section's text, and so its revision, as they were.
  const firstRevision = previousRevision + (firstDoc.eq(originalDoc) ? 0 : 1);
  const secondRevision = 1;
  return annotations.map((originalAnnotation) => {
    if (originalAnnotation.entryId !== original.id) return originalAnnotation;
    const annotation = originalAnnotation.anchor
      ? originalAnnotation
      : migrateLegacyCommentAnchor(originalAnnotation, originalDoc, previousRevision);
    const range = resolveCommentAnchor(annotation, originalDoc);
    if (!range || annotation.anchor?.entryRevision !== previousRevision)
      return detached(annotation, original.id, firstRevision);
    if (range.to <= splitAt)
      return rebased(annotation, firstDoc, firstMapping.map(range.from, 1), firstMapping.map(range.to, -1), original.id, firstRevision);
    if (range.from >= splitAt) {
      return rebased(
        annotation,
        secondDoc,
        secondMapping.map(range.from - secondOffset, 1),
        secondMapping.map(range.to - secondOffset, -1),
        secondId,
        secondRevision,
      );
    }
    // A quote crossing the cut no longer has one continuous location. Keep it and its text,
    // but detach it so the UI never points at the wrong passage.
    return detached(annotation, original.id, firstRevision);
  });
}

/** Splits a manuscript section at a ProseMirror document position. */
export function splitEntry(
  project: Project,
  entryId: string,
  pos: number,
  newTitle: string,
): Project {
  const original = readSection(project, entryId);
  const title = newTitle.trim();
  if (!title) throw new Error("The new section needs a title.");
  const doc = readDocument(original.content);
  if (!Number.isInteger(pos) || pos <= 0 || pos >= doc.content.size)
    throw new Error("Place the cursor inside the section to split it.");

  // A cut through a table or an inner list can leave a half that cannot be saved: each is mended, or nothing is split.
  const first = savablePiece(doc.cut(0, pos));
  const second = savablePiece(doc.cut(pos, doc.content.size));
  if (!first || !second) throw new Error("The section cannot be split at this position.");
  const firstDoc = first.doc, secondDoc = second.doc;
  const splitDepth = doc.resolve(pos).depth;
  const secondOffset = pos - splitDepth;
  const timestamp = now();
  const nextRevision = (original.contentRevision ?? 0) + (firstDoc.eq(doc) ? 0 : 1);
  const nextOriginal = {
    ...original,
    content: firstDoc.toJSON(),
    text: textOf(firstDoc.toJSON()),
    contentRevision: nextRevision,
    updatedAt: timestamp,
  };
  const nextEntry = entry("section", title);
  nextEntry.content = secondDoc.toJSON();
  nextEntry.text = textOf(nextEntry.content);
  nextEntry.contentRevision = 1;
  nextEntry.updatedAt = timestamp;
  const base: Project = {
    ...project,
    updatedAt: timestamp,
    entries: project.entries.map((item) => item.id === original.id ? nextOriginal : item),
    ...(project.annotations
      ? {
          annotations: updatedAnnotationsForSplit(
            project.annotations,
            original,
            doc,
            firstDoc,
            secondDoc,
            first.mapping,
            second.mapping,
            pos,
            secondOffset,
            nextEntry.id,
          ),
        }
      : {}),
  };
  return addSectionEntry(base, nextEntry, groupOf(project, original), original.id);
}

function updatedAnnotationsForMerge(
  annotations: Annotation[],
  first: Entry,
  second: Entry,
  firstDoc: ReturnType<typeof readDocument>,
  secondDoc: ReturnType<typeof readDocument>,
  mergedDoc: ReturnType<typeof readDocument>,
  mergedRevision: number,
): Annotation[] {
  const firstRevision = first.contentRevision ?? 0;
  const secondRevision = second.contentRevision ?? 0;
  return annotations.flatMap((originalAnnotation) => {
    const isFirst = originalAnnotation.entryId === first.id;
    const isSecond = originalAnnotation.entryId === second.id;
    if (!isFirst && !isSecond) return [originalAnnotation];
    const source = isFirst ? firstDoc : secondDoc;
    const revision = isFirst ? firstRevision : secondRevision;
    const annotation = originalAnnotation.anchor
      ? originalAnnotation
      : migrateLegacyCommentAnchor(originalAnnotation, source, revision);
    const range = resolveCommentAnchor(annotation, source);
    if (!range || annotation.anchor?.entryRevision !== revision)
      return [detached(annotation, first.id, mergedRevision)];
    const offset = isSecond ? firstDoc.content.size : 0;
    return [
      rebased(
        annotation,
        mergedDoc,
        range.from + offset,
        range.to + offset,
        first.id,
        mergedRevision,
      ),
    ];
  });
}

function uniqueUses(uses: NonNullable<Entry["uses"]>) {
  const seen = new Set<string>();
  return uses.filter((use) => {
    const key = `${use.projectId}\u0000${use.sectionId}\u0000${use.date}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

/** Fragments that remember the removed section (origin, uses) point at the merged section now. */
function repointRemembered(item: Entry, removedId: string, keptId: string, shift: number): Entry {
  const origin = item.origin?.sectionId === removedId
    ? { ...item.origin, sectionId: keptId, from: item.origin.from + shift, to: item.origin.to + shift }
    : item.origin;
  if (!item.uses?.some((use) => use.sectionId === removedId)) return { ...item, origin };
  const uses = uniqueUses(item.uses.map((use) => use.sectionId === removedId ? { ...use, sectionId: keptId } : use));
  return { ...item, origin, uses };
}

/** Appends the next section's content to the first and rebases any attached comments. */
export function mergeEntries(project: Project, firstId: string, secondId: string): Project {
  const first = readSection(project, firstId);
  const second = readSection(project, secondId);
  const firstIndex = project.order.indexOf(firstId);
  if (project.order[firstIndex + 1] !== secondId)
    throw new Error("Choose the next section to merge.");
  if (groupOf(project, first) !== groupOf(project, second))
    throw new Error("Sections must be in the same top-level section to merge.");

  const firstDoc = readDocument(first.content);
  const secondDoc = readDocument(second.content);
  const mergedDoc = firstDoc.copy(firstDoc.content.append(secondDoc.content));
  try {
    mergedDoc.check();
  } catch {
    throw new Error("These sections cannot be merged safely.");
  }
  const timestamp = now();
  const mergedRevision = (first.contentRevision ?? 0) + 1;
  const mergedContent = mergedDoc.toJSON();
  // What the second section carried besides its text must not vanish: synopses join with a blank line,
  // tags and uses combine without repeats (first section's first); the first section's own draft status,
  // title, group and the rest stay. A field neither section has is not added.
  const synopsis = [first.synopsis, second.synopsis].filter((text) => text && text.trim()).join("\n\n");
  const tags = [...new Set([...(first.tags ?? []), ...(second.tags ?? [])])];
  const uses = uniqueUses([...(first.uses ?? []), ...(second.uses ?? [])]);
  const carried = {
    ...(synopsis ? { synopsis } : {}),
    ...(tags.length ? { tags } : {}),
    ...(uses.length ? { uses } : {}),
  };
  const annotations = project.annotations?.length
    ? updatedAnnotationsForMerge(
        project.annotations,
        first,
        second,
        firstDoc,
        secondDoc,
        mergedDoc,
        mergedRevision,
      )
    : project.annotations;
  return {
    ...project,
    updatedAt: timestamp,
    order: project.order.filter((id) => id !== secondId),
    entries: project.entries
      .filter((item) => item.id !== secondId)
      .map((item) => item.id === firstId
        ? {
            ...item,
            content: mergedContent,
            text: textOf(mergedContent),
            contentRevision: mergedRevision,
            updatedAt: timestamp,
            ...carried,
          }
        : item)
      .map((item) => repointRemembered(item, secondId, firstId, firstDoc.content.size)),
    ...(annotations ? { annotations } : {}),
  };
}
