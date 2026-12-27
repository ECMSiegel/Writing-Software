import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { now, type Entry, type Project } from "../model";
import type { NoticeAction } from "../components/Notice";
import { moveWithin, reorderKind } from "../components/dragReorder";
import { addGroup, deleteGroup, groupTitle, renameGroup, arrangeGroup, reorderInGroup, setGroupColour, setHeaderColour } from "../organization/groups";
import { removeSource } from "../research/citationActions";
import { storage } from "../storage";
import type { SaveQueue } from "../save-queue";
import { pdfHolderIds, prune, select, type Split } from "../split";
import type { Swatch } from "../appearance";
import type { NameDialog } from "./ProjectDialogs";
import type { Mutate } from "./useProjectMutation";
import type { RemovalPlan, useSectionScroll } from "./useSectionScroll";

// The actions on the open project's sections, headers, sources and fragments: rename, delete (each with a
// safety snapshot and one Undo) and reorder. Every action reads the project as it is when it runs, through
// `current`, never a copy taken when the hook was called.
export type EntryActionDeps = {
  current: MutableRefObject<Project | null>;
  queue: SaveQueue;
  mutate: Mutate;
  notifyUndo: (text: string, stepId?: number | null) => void;
  run: (action: () => Promise<void>) => Promise<void>;
  setNotice: (text: string, action?: NoticeAction) => void;
  setNameDialog: Dispatch<SetStateAction<NameDialog | null>>;
  sectionScrollRef: MutableRefObject<ReturnType<typeof useSectionScroll> | null>;
  splitRef: MutableRefObject<Split | null>;
  setSplit: Dispatch<SetStateAction<Split | null>>;
  setActive: Dispatch<SetStateAction<string>>;
  activeRef: MutableRefObject<string>;
  survivingEntry: (open: Split | null, pruned: Split | null, gone: (id: string) => boolean) => string;
};

export type EntryActions = {
  rename(e: Entry): void;
  remove(e: Entry): void;
  removeMany(entries: Entry[]): void;
  reorder(id: string, to: number): void;
  arrange(groupId: string, ids: string[]): void;
  addTopSection(): void;
  renameTopSection(id: string): void;
  colourHeader(id: string, colour: Swatch): void;
  deleteTopSection(id: string): void;
  deleteSource(id: string): void;
  reorderFragment(id: string, to: number): void;
  reorderResearch(list: "sources" | "notes", id: string, to: number): void;
};

export function useEntryActions(deps: EntryActionDeps): EntryActions {
  const { current, queue, mutate, notifyUndo, run, setNotice, setNameDialog, sectionScrollRef, splitRef, setSplit, setActive, activeRef, survivingEntry } = deps;
  const rename = (e: Entry) => {
    const projectId = current.current?.id;
    setNameDialog({
      title: "Rename " + e.kind,
      label: "Title",
      value: e.title,
      action: (title) => {
        // SC-24: the entry may have gone, or another project opened, while the dialog was open: then nothing is renamed.
        if (current.current?.id !== projectId || !current.current?.entries.some((x) => x.id === e.id)) return;
        mutate((p) => ({
          ...p,
          entries: p.entries.map((x) =>
            x.id === e.id ? { ...x, title, updatedAt: now() } : x,
          ),
        }), undefined, { label: e.kind === "fragment" ? "Rename fragment" : "Rename section", undo: true, discrete: true });
      },
    });
  };
  // A split showing a deleted entry closes; a surviving pane stays. In the scrolling view its writing pane follows the caret.
  const settleRemoval = (gone: ReadonlySet<string>, plan: RemovalPlan) => {
    const p = current.current!, open = plan?.nextCaret && splitRef.current ? select(splitRef.current, plan.nextCaret) : splitRef.current;
    const pruned = prune(open, p.entries.map((x) => x.id), pdfHolderIds(p.research));
    splitRef.current = pruned;
    setSplit(pruned);
    if (!sectionScrollRef.current?.finishRemoval(plan, p) && gone.has(activeRef.current))
      setActive(survivingEntry(open, pruned, (id) => gone.has(id)) || p.order[0] || p.entries[0]?.id || "");
  };
  const remove = (e: Entry) => void run(async () => {
    await queue.flush();
    const starting = current.current;
    if (!starting?.entries.some((x) => x.id === e.id)) return;
    await storage.snapshot(starting.id, `Before deleting “${e.title}”`);
    const before = current.current;
    if (!before || before.id !== starting.id || !before.entries.some((x) => x.id === e.id)) return;
    const plan = sectionScrollRef.current?.planRemoval(new Set([e.id])) ?? null;
    const step = mutate((p) => ({
      ...p,
      entries: p.entries.filter((x) => x.id !== e.id),
      order: p.order.filter((x) => x !== e.id),
    }), undefined, { label: `Delete ${e.kind}: ${e.title}`, undo: true, discrete: true });
    if (step === null) return; // refused (edits are held): that is said when they are free again
    settleRemoval(new Set([e.id]), plan);
    notifyUndo(`Deleted “${e.title}”`, step);
  });
  // Delete a selection of sections: one safety snapshot, one mutation, one Undo.
  const removeMany = (entries: Entry[]) => void run(async () => {
    await queue.flush();
    const starting = current.current;
    if (!starting) return;
    const wanted = new Set(entries.map((x) => x.id));
    const first = starting.entries.filter((x) => wanted.has(x.id));
    if (!first.length) return;
    if (first.length === 1) { remove(first[0]); return; }
    await storage.snapshot(starting.id, `Before deleting ${first.length} sections`);
    const before = current.current;
    if (!before || before.id !== starting.id) return;
    const gone = before.entries.filter((x) => wanted.has(x.id));
    if (!gone.length) return;
    if (gone.length === 1) { remove(gone[0]); return; }
    const ids = new Set(gone.map((x) => x.id));
    const plan = sectionScrollRef.current?.planRemoval(ids) ?? null;
    const step = mutate((p) => ({
      ...p,
      entries: p.entries.filter((x) => !ids.has(x.id)),
      order: p.order.filter((x) => !ids.has(x)),
    }), undefined, { label: `Delete ${ids.size} sections`, undo: true, discrete: true });
    if (step === null) return;
    settleRemoval(ids, plan);
    notifyUndo(`Deleted ${ids.size} sections`, step);
  });

  // One action is one step: a name never folds, and a move or a colour folds only with the same thing again (`group`).
  // HS9: `to` is the index among the entries of the section's own top-level section
  // (the whole manuscript when there are no custom sections).
  const reorder = (id: string, to: number) => { sectionScrollRef.current?.holdView(); mutate((p) => reorderInGroup(p, id, to), undefined, { label: "Reorder sections", undo: true, group: id }); };
  // A drag of several picked rows: the header's whole new order, those brought from other headers included, as one step.
  const arrange = (groupId: string, ids: string[]) => { sectionScrollRef.current?.holdView(); mutate((p) => arrangeGroup(p, groupId, ids), undefined, { label: "Reorder sections", undo: true, discrete: true }); };
  // Ruling (B5): a header made or renamed is changed only in the project that was open when the box opened.
  const addTopSection = () => {
    const projectId = current.current?.id;
    setNameDialog({
      title: "New header",
      label: "Title",
      value: "",
      action: (title) => {
        if (current.current?.id !== projectId) return;
        void mutate((p) => addGroup(p, title), undefined, { label: "Add header", undo: true, discrete: true });
      },
    });
  };
  const renameTopSection = (id: string) => {
    const projectId = current.current?.id;
    setNameDialog({
      title: "Rename header",
      label: "Title",
      value: groupTitle(current.current!, id),
      action: (title) => {
        if (current.current?.id !== projectId) return;
        void mutate((p) => renameGroup(p, id, title), undefined, { label: "Rename header", undo: true, discrete: true });
      },
    });
  };
  const colourHeader = (id: string, colour: Swatch) =>
    // Each helper ignores the other's ids: built-in headers -> headerColours, custom -> groups[].colour.
    mutate((p) => setGroupColour(setHeaderColour(p, id, colour), id, colour), undefined, { label: "Colour header", undo: true, group: id });
  const deleteTopSection = (id: string) => {
    const name = groupTitle(current.current!, id);
    void run(async () => {
      await queue.flush();
      const starting = current.current;
      if (!starting?.groups?.some((group) => group.id === id)) return;
      await storage.snapshot(starting.id, `Before deleting header “${name}”`);
      const before = current.current;
      const currentName = before ? groupTitle(before, id) : name;
      if (!before || before.id !== starting.id || !before.groups?.some((group) => group.id === id)) return;
      const step = mutate((p) => deleteGroup(p, id), undefined, { label: `Delete header: ${currentName}`, undo: true, discrete: true });
      if (step === null) return;
      notifyUndo(`Deleted header “${currentName}”. Its entries are in ${groupTitle(current.current!, "manuscript")}.`, step);
    });
  };
  const deleteSource = (id: string) => {
    const source = current.current?.research?.sources.find((item) => item.id === id);
    const research = current.current?.research;
    if (!source || !research) return;
    const result = removeSource(research, id);
    if ("error" in result) {
      setNotice(result.error);
      return;
    }
    void run(async () => {
      await queue.flush();
      const starting = current.current;
      if (!starting) return;
      await storage.snapshot(starting.id, `Before deleting source “${source.title || "Untitled source"}”`);
      const before = current.current;
      if (!before || before.id !== starting.id) return;
      const currentSource = before.research?.sources.find((item) => item.id === id);
      const fresh = before.research && removeSource(before.research, id);
      if (!currentSource || !fresh) return;
      if ("error" in fresh) {
        setNotice(fresh.error);
        return;
      }
      const sourceTitle = currentSource.title || "Untitled source";
      const step = mutate((p) => ({ ...p, research: fresh.data }), undefined, { label: `Delete source: ${sourceTitle}`, undo: true, discrete: true });
      if (step === null) return;
      // A pane showing the deleted source's PDF closes, as remove() does for an entry.
      const after = current.current!;
      const pruned = prune(splitRef.current, after.entries.map((x) => x.id), pdfHolderIds(after.research));
      splitRef.current = pruned;
      setSplit(pruned);
      notifyUndo(`Deleted source “${sourceTitle}”`, step);
    });
  };
  // Fragments have no order array: their order is their place in `entries` (saved as the header's entryIds).
  const reorderFragment = (id: string, to: number) =>
    mutate((p) => ({ ...p, entries: reorderKind(p.entries, "fragment", id, to) }), undefined, { label: "Reorder fragments", undo: true, group: id });
  const reorderResearch = (list: "sources" | "notes", id: string, to: number) =>
    mutate((p) => {
      const r = p.research;
      if (!r) return p;
      const at = (items: { id: string }[]) => items.findIndex((x) => x.id === id);
      return {
        ...p,
        research:
          list === "sources"
            ? { ...r, sources: moveWithin(r.sources, at(r.sources), to) }
            : { ...r, notes: moveWithin(r.notes, at(r.notes), to) },
      };
    }, undefined, { label: list === "sources" ? "Reorder sources" : "Reorder notes", undo: true, group: id });
  return {
    rename, remove, removeMany, reorder, arrange, addTopSection, renameTopSection, colourHeader,
    deleteTopSection, deleteSource, reorderFragment, reorderResearch,
  };
}
