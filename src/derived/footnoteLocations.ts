import type { JSONContent } from "@tiptap/react";
import type { Project } from "../model";

/** `nth` is the marker's 1-based place among its entry's distinct marker ids (document order); `count` is how many there are. */
export type FootnoteLocation = { entryId: string; title: string; nth: number; count: number };

const cache = new WeakMap<Project, ReadonlyMap<string, FootnoteLocation>>();

function collect(node: JSONContent, found: string[]) {
  if (node.type === "footnoteReference" && typeof node.attrs?.id === "string")
    found.push(node.attrs.id);
  node.content?.forEach((child) => collect(child, found));
  return found;
}

/** Where each footnote's marker sits: the first entry (in project order) that holds it, and its place there. */
export function footnoteLocations(project: Project): ReadonlyMap<string, FootnoteLocation> {
  const known = cache.get(project);
  if (known) return known;
  const map = new Map<string, FootnoteLocation>();
  for (const entry of project.entries) {
    const ids = [...new Set(collect(entry.content, []))];
    ids.forEach((id, index) => {
      if (!map.has(id)) map.set(id, { entryId: entry.id, title: entry.title, nth: index + 1, count: ids.length });
    });
  }
  cache.set(project, map);
  return map;
}

/** A quiet location line such as "in Chapter 2" or "in Chapter 2 -- note 2 of 3". */
export function placeLine(where: FootnoteLocation, word: "note" | "citation"): string {
  return where.count > 1
    ? `in ${where.title} -- ${word} ${where.nth} of ${where.count}`
    : `in ${where.title}`;
}
