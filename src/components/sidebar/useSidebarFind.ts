import type { Entry, Project } from "../../model";
import { allActions } from "../../actions/core";
import { findFootnotesInProject, findInProject } from "../../organization/replaceAll";
import { groupOf } from "../../organization/groups";
import { NOTE_KINDS, type CollectionRow, type Props } from "./types";

/** What the sidebar lists for the search and the collections: the project's sections and fragments,
 *  the Research and Comments rows, and the hits of Find in project. Plain values; no effects. */
export function useSidebarFind(project: Project, query: string, props: Pick<Props, "collectionItems">) {
  const sections = project.order
    .map((id) => project.entries.find((e) => e.id === id))
    .filter((e): e is Entry => !!e);
  const findHits = query ? findInProject(project, query, { caseSensitive: false, wholeWord: false }) : [];
  const footnoteHits = query ? findFootnotesInProject(project, query, { caseSensitive: false, wholeWord: false }) : [];
  const replaceLabel = allActions().find((a) => a.id === "edit.replaceInProject")?.label ?? "";
  const matches = (e: Entry) =>
    !query || (e.title + " " + e.text).toLowerCase().includes(query.toLowerCase());
  /** The section entries listed under one manuscript-type top-level section (all, or shown). */
  const allIn = (gid: string) => sections.filter((e) => groupOf(project, e) === gid);
  const shownIn = (gid: string) => allIn(gid).filter(matches);
  const allFragments = project.entries.filter((e) => e.kind === "fragment");
  const fragmentEntries = allFragments.filter(matches);
  // Research rows: Bibliography is a fixed first row; each source is one
  // draggable unit with its PDF row; notes are their own list. App.tsx tells
  // notes from sources by `detail` (a note kind) and names a PDF `pdf:<sourceId>`.
  const shownItem = (item: CollectionRow) =>
    !query ||
    (item.title + " " + item.detail).toLowerCase().includes(query.toLowerCase());
  let bibliographyRow: CollectionRow | undefined;
  const sourceUnits: { id: string; rows: CollectionRow[] }[] = [];
  const noteRows: CollectionRow[] = [];
  // A `pdf:` row with no source of its own is a standalone Research PDF.
  const looseRows: CollectionRow[] = [];
  for (const item of props.collectionItems?.research ?? []) {
    if (item.id === "bibliography") bibliographyRow = item;
    else if (item.id.startsWith("pdf:")) {
      const unit = sourceUnits.find((u) => "pdf:" + u.id === item.id);
      if (unit) unit.rows.push(item);
      else looseRows.push(item);
    }
    else if (item.detail && NOTE_KINDS.has(item.detail)) noteRows.push(item);
    else sourceUnits.push({ id: item.id, rows: [item] });
  }
  const shownSources = sourceUnits
    .map((u) => ({ ...u, rows: u.rows.filter(shownItem) }))
    .filter((u) => u.rows.length > 0);
  const shownNotes = noteRows.filter(shownItem);
  const shownLoose = looseRows.filter(shownItem);
  const allSourceIds = sourceUnits.map((u) => u.id);
  const allNoteIds = noteRows.map((n) => n.id);
  return {
    sections,
    findHits,
    footnoteHits,
    replaceLabel,
    matches,
    allIn,
    shownIn,
    allFragments,
    fragmentEntries,
    shownItem,
    bibliographyRow,
    shownSources,
    shownNotes,
    shownLoose,
    allSourceIds,
    allNoteIds,
  };
}
