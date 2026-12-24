// Word's comments (card D9): the one reader of word/comments.xml, the marks in the text that say which words each
// one is on, and the step that makes them the project's comments.
import type JSZip from "jszip";
import type { JSONContent } from "@tiptap/react";
import { assertTreeDepth, validateXmlSafe } from "./importLimits";
import { createCommentAnchor, migrateLegacyCommentAnchor, readEntryDocument } from "../editor/commentAnchors";
import { addComment } from "../organization/commentOps";
import type { Project } from "../model";

export type WordComment = { id: string; author: string; date: string | null; text: string };

const attr = (el: Element, name: string) => el.getAttribute(`w:${name}`) ?? el.getAttribute(name);

/** Words deleted or moved away under tracked changes: not read, by the body's reader or this one. */
export const takenAway = (el: Element): boolean => el.localName === "del" || el.localName === "moveFrom";

/**
 * What both readers read in place of an element: nothing of words taken away, and of mc:AlternateContent (Word wraps
 * an emoji so) its fallback alone.
 */
export function readAs(el: Element): Element | null {
  if (takenAway(el)) return null;
  if (el.localName !== "AlternateContent") return el;
  return Array.from(el.children).find((child) => child.localName === "Fallback") ?? null;
}

/** A comment's words, its paragraphs on lines of their own. */
function commentText(comment: Element): string {
  let text = "";
  let paragraphs = 0;
  const walk = (parent: Element, depth: number): void => {
    assertTreeDepth(depth);
    const inRun = parent.localName === "r"; // a w:tab under w:tabs is a setting
    for (const child of Array.from(parent.children)) {
      const el = readAs(child);
      if (!el) continue;
      const name = el.localName;
      if (name === "p") text += paragraphs++ ? "\n" : "";
      if (name === "t") text += el.textContent ?? "";
      else if (inRun && name === "tab") text += "\t";
      else if (inRun && (name === "br" || name === "cr")) text += "\n";
      else if (inRun && name === "noBreakHyphen") text += "-";
      else walk(el, depth + 1);
    }
  };
  walk(comment, 1);
  return text.trim();
}

/** The comments in the file, replies among them; null when word/comments.xml is there and cannot be read. */
export async function readWordComments(zip: JSZip): Promise<WordComment[] | null> {
  const entry = zip.file("word/comments.xml");
  if (!entry) return [];
  const xml = await entry.async("text");
  validateXmlSafe(xml);
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(xml, "application/xml");
  } catch {
    return null;
  }
  // A browser does not throw: it hands back what it could read, with a parsererror in it.
  if (doc.querySelector("parsererror")) return null;
  return Array.from(doc.documentElement.children)
    .filter((el) => el.localName === "comment")
    .map((el) => ({ id: attr(el, "id") ?? "", author: (attr(el, "author") ?? "").trim(), date: attr(el, "date"), text: commentText(el) }));
}

/**
 * The comment marks in the body. `marked`: every comment the text points at. `over(run)`: the comments whose two
 * range marks the run stands between; a range that is never closed covers nothing, rather than the rest of the file.
 */
export function commentMarks(body: Element): { marked: Set<string>; over: (run: Element) => string[] } {
  const marked = new Set<string>();
  const open = new Set<string>();
  const closed = new Set<string>();
  const runs = new Map<Element, string[]>();
  for (const el of Array.from(body.getElementsByTagName("*"))) {
    const name = el.localName;
    if (name === "r" && open.size) runs.set(el, [...open]);
    if (name !== "commentRangeStart" && name !== "commentRangeEnd" && name !== "commentReference") continue;
    const id = attr(el, "id") ?? "";
    marked.add(id);
    if (name === "commentRangeStart") open.add(id);
    else if (name === "commentRangeEnd" && open.delete(id)) closed.add(id);
  }
  return { marked, over: (run) => (runs.get(run) ?? []).filter((id) => closed.has(id)) };
}

/**
 * Makes each comment a comment of the first section, the author's name before its text. `inside` says which pieces
 * of the built text each comment covered in Word, so its words are never searched for and a phrase that stands
 * twice keeps its comment on the right one. A comment with no words left is still made, and counted in `unplaced`.
 */
export function attachWordComments(
  project: Project,
  comments: WordComment[],
  inside: Map<JSONContent, string[]>,
): { project: Project; unplaced: number } {
  const entry = project.entries[0];
  const doc = readEntryDocument(entry)!;
  const spans = new Map<string, { from: number; to: number; letters: number }>();
  // Positions are counted on the built text itself: the editor's document joins neighbouring pieces into one.
  const walk = (node: JSONContent, at: number): number => {
    let size = node.text?.length ?? 0;
    if (node.text === undefined) {
      for (const child of node.content ?? []) size += walk(child, at + 1 + size);
      size = doc.type.schema.nodes[node.type!].isLeaf ? 1 : size + 2;
    }
    for (const id of inside.get(node) ?? []) {
      const { from, letters } = spans.get(id) ?? { from: at, letters: 0 };
      spans.set(id, { from, to: at + size, letters: letters + (node.text?.length ?? 0) });
    }
    return size;
  };
  let at = 0;
  for (const block of entry.content.content ?? []) at += walk(block, at);

  const revision = entry.contentRevision ?? 0;
  let next = project;
  let unplaced = 0;
  for (const { id, author, text } of comments) {
    const span = spans.get(id);
    // Other words between its pieces (a merged cell's text moves up to the cell above): not a place Word had it.
    const together = span && doc.textBetween(span.from, span.to).length === span.letters;
    const anchor = together && createCommentAnchor(doc, span.from, span.to, revision);
    if (!anchor) unplaced += 1;
    next = addComment(next, {
      entryId: entry.id,
      quote: anchor ? doc.textBetween(anchor.from, anchor.to, "\n") : "",
      anchor: anchor || undefined,
      text: [author, text].filter(Boolean).join(": "),
    });
  }
  // Those without words get the detached anchor the app gives any comment without a quote.
  const annotations = next.annotations?.map((a) => migrateLegacyCommentAnchor(a, doc, revision));
  return { project: { ...next, annotations }, unplaced };
}
