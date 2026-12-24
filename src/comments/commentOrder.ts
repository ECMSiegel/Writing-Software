import type { Annotation, Project } from "../model";

/** On its words: an anchor that is attached and not lost. Everything else stands last in its section. */
const placed = (a: Annotation) => a.anchor?.status === "attached" && !a.anchor.lost;

/** Its words are on a page: `goToComment` puts the caret into them. A comment from before anchors is looked for. */
export const onWords = (p: Project, a: Annotation) => !!a.quote && (!a.anchor || placed(a)) && p.entries.some((e) => e.id === a.entryId);

const shown = (p: Project, showResolved: boolean) => (p.annotations ?? []).filter((a) => showResolved || !a.resolved);

/** Comments of sections that still exist: sections in `project.order`, then the other entries in `entries` order;
 *  inside a section by place, lost and whole-section ones last. Ticked ones only with `showResolved`. */
export function commentsInOrder(p: Project, showResolved: boolean): Annotation[] {
  const exists = new Set(p.entries.map((e) => e.id));
  const ids = [...new Set([...p.order.filter((id) => exists.has(id)), ...p.entries.map((e) => e.id)])];
  const all = shown(p, showResolved);
  return ids.flatMap((id) => {
    const here = all.filter((a) => a.entryId === id);
    return [...here.filter(placed).sort((a, b) => a.anchor!.from - b.anchor!.from), ...here.filter((a) => !placed(a))];
  });
}

/** Comments whose section no longer exists, in the order they are saved. */
export function commentsOfDeletedSections(p: Project, showResolved: boolean): Annotation[] {
  const exists = new Set(p.entries.map((e) => e.id));
  return shown(p, showResolved).filter((a) => !exists.has(a.entryId));
}

/** What next and previous walk through (K8.4). */
export function walkOrder(p: Project, showResolved: boolean): Annotation[] {
  return [...commentsInOrder(p, showResolved), ...commentsOfDeletedSections(p, showResolved)];
}

/** One dash per comment, then one last dash for all comments of deleted sections, when there are any. */
export function railOrder(
  p: Project,
  showResolved: boolean,
): ({ kind: "comment"; comment: Annotation } | { kind: "deleted"; count: number })[] {
  const deleted = commentsOfDeletedSections(p, showResolved).length;
  return [
    ...commentsInOrder(p, showResolved).map((comment) => ({ kind: "comment" as const, comment })),
    ...(deleted ? [{ kind: "deleted" as const, count: deleted }] : []),
  ];
}

/** Unticked comments, those of deleted sections included. */
export const commentCount = (p: Project): number => (p.annotations ?? []).filter((a) => !a.resolved).length;

export const resolvedCount = (p: Project): number => (p.annotations ?? []).filter((a) => a.resolved).length;
