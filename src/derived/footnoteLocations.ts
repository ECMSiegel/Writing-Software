import type { JSONContent } from "@tiptap/react";
import type { Entry, Project } from "../model";

/** `nth` is the marker's 1-based place among its entry's distinct marker ids (document order); `count` is how many there are. */
export type FootnoteLocation = { entryId: string; title: string; nth: number; count: number };

const cache = new WeakMap<Project, ReadonlyMap<string, FootnoteLocation>>();

export function collect(node: JSONContent, found: string[]) {
  if (node.type === "footnoteReference" && typeof node.attrs?.id === "string")
    found.push(node.attrs.id);
  node.content?.forEach((child) => collect(child, found));
  return found;
}

const placesIn = (entry: Entry): [string, FootnoteLocation][] =>
  [...new Set(collect(entry.content, []))].map((id, index, ids) => [id, { entryId: entry.id, title: entry.title, nth: index + 1, count: ids.length }]);

/** Where each footnote's marker sits: the first section of the manuscript that holds it, else the first fragment, and its place there. */
export function footnoteLocations(project: Project): ReadonlyMap<string, FootnoteLocation> {
  const known = cache.get(project);
  if (known) return known;
  const map = new Map<string, FootnoteLocation>();
  const manuscript = project.order.flatMap((id) => project.entries.find((entry) => entry.id === id) ?? []);
  for (const entry of new Set([...manuscript, ...project.entries]))
    for (const [id, place] of placesIn(entry)) if (!map.has(id)) map.set(id, place);
  cache.set(project, map);
  return map;
}

/** Where the footnote's marker sits in the entry `entryId`; without one, wherever it is found first. */
export function footnotePlace(project: Project, footnoteId: string, entryId?: string): FootnoteLocation | undefined {
  if (!entryId) return footnoteLocations(project).get(footnoteId);
  const entry = project.entries.find((candidate) => candidate.id === entryId);
  return entry && new Map(placesIn(entry)).get(footnoteId);
}

/** A quiet location line such as "in Chapter 2" or "in Chapter 2 -- note 2 of 3". */
export function placeLine(where: FootnoteLocation, word: "note" | "citation"): string {
  return where.count > 1
    ? `in ${where.title} -- ${word} ${where.nth} of ${where.count}`
    : `in ${where.title}`;
}

/** Stops an export at the first mark that has no note (a passage pasted from another project, before 0.8.0), and says where it is. */
export function refuseLostMarks(project: Pick<Project, "order" | "entries" | "research">): void {
  const notes = new Set(project.research?.footnotes.map((note) => note.id));
  for (const id of project.order) {
    const entry = project.entries.find((candidate) => candidate.id === id && candidate.kind === "section");
    const lost = entry && placesIn(entry).find(([mark]) => !notes.has(mark))?.[1];
    if (lost) throw new Error(`A footnote mark in “${lost.title}” has no matching note (mark ${lost.nth} of ${lost.count} there). Delete that mark in the text, then export again.`);
  }
}
