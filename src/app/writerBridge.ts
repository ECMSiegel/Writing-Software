import type { MutableRefObject } from "react";
import type { JSONContent } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { now, type Project } from "../model";
import { defaultPageLayout, type PageLayout } from "../editor/formatting";
import { ridersOn } from "../editor/projectRider";
import { editorSettings } from "../research/documentSettingsDefaults";
import type { DocumentSettings } from "../research/types";
import type { exportMarginsFromScreen } from "../page/margins";
import { applyLayoutChange, changedLayoutKeys, layoutUndoable } from "../page/applyLayout";
import type { ChangeOptions } from "../undo/stack";

/**
 * What the five editor-to-project writers need from App: the one copy of the open project, the
 * epoch counter, the amendment channel, the pointer flag and the two write functions. This file
 * owns no ref and no state; App builds the bridge from its own each time it renders a Writer.
 */
export type WriterBridge = {
  current: MutableRefObject<Project | null>;
  editorEpochRef: MutableRefObject<number>;
  pendingContentChange: MutableRefObject<{
    projectId: string;
    entryId: string;
    amend: (project: Project) => Project;
    undoLabel?: string;
  } | null>;
  pointerInput: MutableRefObject<boolean>;
  mutate: (
    change: (p: Project) => Project,
    edit?: { entryId: string; transaction: Transaction },
    undo?: ChangeOptions,
  ) => number | null;
  notifyUndo: (text: string, stepId?: number | null) => void;
};

// What the notice and the Undo button call a page choice.
const PAGE_SETUP_NAMES: Record<string, string> = {
  pageNumbers: "Page numbers",
  pageNumberPosition: "Page number position",
  pageFirstDifferent: "Different first page",
  pageHeaderText: "Page header text",
  pageFooterText: "Page footer text",
};
const LAYOUT_NAMES: Record<string, string> = {
  paper: "Paper size",
  marginsLinked: "Link margins",
  lineLength: "Line length",
  topGap: "Space above the text",
  zoom: "Zoom",
  mode: "Page view",
};

/**
 * The editor these handlers belong to: the epoch it was mounted under, its project and its section. In the mode
 * (SC-7) `isLive` says whether its mount is still the section's live holder and `mount` names it in the log;
 * the ordinary path passes neither.
 */
export type WriterWho = { mountEpoch: number; projectId: string; entryId: string; isLive?: () => boolean; mount?: number };

/**
 * The five Writer props that write the project. Each one first checks that its editor is still the
 * live one (epoch, project id, its entry still in the project, then its mount, in that order) and
 * does nothing otherwise but log the drop (SD11).
 */
export function makeWriterHandlers(bridge: WriterBridge, who: WriterWho) {
  const { current, editorEpochRef, pendingContentChange, pointerInput, mutate, notifyUndo } = bridge;
  const { mountEpoch } = who;
  const drop = (reason: "epoch" | "project" | "entry" | "mount") => {
    console.warn("Stale write dropped", { entryId: who.entryId, mountEpoch, mount: who.mount, reason });
    return true;
  };
  // An editor mounted before the latest restore holds old text; a late change from the editor of a project that is
  // no longer open must not land in the open one (a duplicate shares its section ids); a deleted section is never
  // recreated; a retired mount of a section never writes over its replacement.
  const stale = () => {
    if (mountEpoch !== editorEpochRef.current) return drop("epoch");
    const open = current.current;
    if (open?.id !== who.projectId) return drop("project");
    if (!open.entries.some((e) => e.id === who.entryId)) return drop("entry");
    if (who.isLive?.() === false) return drop("mount");
    return false;
  };
  return {
    onFootnoteTextChange(id: string, text: string) {
      if (stale()) return;
      mutate((p) => ({
        ...p,
        research: p.research && {
          ...p.research,
          footnotes: p.research.footnotes.map((n) =>
            n.id === id ? { ...n, text } : n,
          ),
        },
      }), undefined, { label: "Edit note", undo: true, group: "footnote:" + id }); // one step for each visit to the note
    },
    onFootnoteDelete(id: string) {
      if (stale()) return;
      // The marker and the empty record must leave in one
      // revision, so the record removal rides on the content
      // change the Writer dispatches right after this call.
      const amendment = {
        projectId: who.projectId,
        entryId: who.entryId,
        undoLabel: "Delete footnote",
        amend: (p: Project): Project => ({
          ...p,
          research: p.research && {
            ...p.research,
            footnotes: p.research.footnotes.filter(
              (n) => n.id !== id || n.text !== "" || n.sourceId,
            ),
          },
        }),
      };
      pendingContentChange.current = amendment;
      // Safety net: if the content change never reached
      // onEdit, drop the amendment instead of applying it to
      // a later, unrelated edit.
      queueMicrotask(() => {
        if (pendingContentChange.current === amendment)
          pendingContentChange.current = null;
      });
    },
    onDocumentSettingsChange(patch: Partial<DocumentSettings>) {
      if (stale()) return;
      // Every caller is a Page setup row (Page numbers, Page header text, Different first page,
      // Position): each change is one undo step, except that typing in the header or footer text folds.
      const typed = "pageHeaderText" in patch || "pageFooterText" in patch;
      const label = PAGE_SETUP_NAMES[Object.keys(patch)[0]] ?? "Page setup";
      mutate((p) => ({
        ...p,
        documentSettings: { ...p.documentSettings, ...patch },
      }), undefined, { label, undo: true, discrete: !typed });
    },
    onLayoutChange(pageLayout: PageLayout, exported?: ReturnType<typeof exportMarginsFromScreen>) {
      if (stale()) return;
      const before = current.current;
      const previous = before?.pageLayout ?? {
        ...defaultPageLayout,
        margin: editorSettings(before?.documentSettings).marginInches * 96,
      };
      const changed = changedLayoutKeys(previous, pageLayout);
      const rulerKeys = changed.filter((key) => key === "margin" || key === "margins");
      const label = rulerKeys.length ? "Margins" : LAYOUT_NAMES[changed[0]] ?? "Page layout";
      // One drag of a ruler marker is one step; every other change is its own.
      const group = rulerKeys.length && pointerInput.current ? `ruler drag: ${rulerKeys.join(" + ")}` : undefined;
      const step = { label, group, discrete: !group };
      mutate(
        (p) => applyLayoutChange(p, pageLayout, exported),
        undefined,
        // Switching Page view or zooming is only how the page is shown; Undo skips it.
        layoutUndoable(changed) ? { ...step, undo: true } : { ...step, undo: false },
      );
    },
    onEdit(content: JSONContent, text: string, transaction: Transaction) {
      if (stale()) return;
      const amendment = pendingContentChange.current;
      pendingContentChange.current = null;
      const riders = ridersOn(transaction);
      const label = amendment?.undoLabel ?? riders[0]?.label;
      // The text and all that goes with it are one change, and one step of undo.
      const step = mutate((p) => {
        const next = { ...p, entries: p.entries.map((e) => e.id === who.entryId ? { ...e, content, text, updatedAt: now() } : e) };
        const amended = amendment?.projectId === p.id && amendment.entryId === who.entryId ? amendment.amend(next) : next;
        return riders.reduce((all, rider) => rider.apply(all), amended);
      }, { entryId: who.entryId, transaction }, label ? { label, undo: true, discrete: true } : { undo: false });
      if (amendment?.undoLabel) notifyUndo("Deleted footnote", step);
    },
  };
}
