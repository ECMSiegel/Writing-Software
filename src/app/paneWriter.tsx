import type { Dispatch, SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import { Writer } from "../Writer";
import type { Entry, Project } from "../model";
import type { ShortcutOverrides } from "../shortcuts/store";
import type { WriterCommands } from "../actions/context";
import type { useCitations } from "./useCitations";
import { projectLayout } from "../layoutTraits";
import { paneNames } from "./panes";
import { formatDate } from "../dates";
import { makeWriterHandlers, type WriterBridge } from "./writerBridge";
import type { ScrollProps } from "../editor/WriterShell";

type Citations = ReturnType<typeof useCitations>;

/** Everything one editor needs from `App`; `App` builds a fresh bag on each call, nothing here is kept. */
export type PaneWriterArgs = {
  // Which section, and where in the split (set for a writer inside the split).
  entry: Entry;
  pane?: { index: number; count: number };
  project: Project | null;
  // The write path: the same refs and functions `writerBridge.ts` receives.
  current: WriterBridge["current"];
  editorEpoch: number;
  editorEpochRef: WriterBridge["editorEpochRef"];
  pendingContentChange: WriterBridge["pendingContentChange"];
  pointerInput: WriterBridge["pointerInput"];
  mutate: WriterBridge["mutate"];
  notifyUndo: WriterBridge["notifyUndo"];
  extract: (editor: Editor) => void;
  addAnnotation: (kind?: "comment" | "task") => void;
  callbacksFor: (id: string) => { editor: (e: Editor | null) => void; writer: (c: WriterCommands | null) => void };
  // What the editor shows.
  shortcuts: ShortcutOverrides;
  focusMode: boolean;
  proseCheck: boolean;
  setFocusMode: (value: boolean | ((prev: boolean) => boolean)) => void;
  setProseCheck: (value: boolean | ((prev: boolean) => boolean)) => void;
  resolveAsset: (assetId: string) => Promise<string | null>;
  onInsertImage: (file: File) => Promise<{ assetId: string; alt: string; width: number; height: number } | null>;
  footnoteNumbers: Citations["footnoteNumbers"];
  inlineCitations: Citations["inlineCitations"];
  peekNote: Citations["peekNote"];
  writerFootnotes: Citations["writerFootnotes"];
  focusedEntryId: string;
  splitOn: boolean;
  splitToolbar: HTMLElement | null;
  // Footnote clicks, link dialog, reattachment, page status.
  cardFits: boolean;
  openCard: (footnoteId?: string) => void;
  setDestination: (destination: string) => void;
  setFullResearch: Dispatch<SetStateAction<boolean>>;
  setFocusFootnote: Dispatch<SetStateAction<string | undefined>>;
  setFocusSource: Dispatch<SetStateAction<string | undefined>>;
  setResearchEpoch: Dispatch<SetStateAction<number>>;
  setResearchTab: Dispatch<SetStateAction<"sources" | "notes" | "footnotes">>;
  reattachment: {
    projectId: string;
    annotationId: string;
    entryId: string;
    entryRevision: number;
    selection: { from: number; to: number } | null;
  } | null;
  setReattachment: Dispatch<SetStateAction<PaneWriterArgs["reattachment"]>>;
  setNameDialog: Dispatch<SetStateAction<{ title: string; label: string; value: string; action: (name: string) => Promise<void> | void } | null>>;
  setPageStatus: Dispatch<SetStateAction<Record<string, { current: number; total: number }>>>;
  /** SC-7: "Scroll through sections" is on in this pane (`entry` is the caret's section); its bindings carry the section writes. */
  scroll?: ScrollProps;
  pausedHistory?: ScrollProps["history"];
  /** SC-7: in the mode, the pane's page status goes through the caret section's live mount. */
  paneStatus?: (status: { current: number; total: number }) => void;
};

/** In the mode the shell's own section writes are unused: each body writes through its mount's binding. */
const NO_EDIT = () => {};

/**
 * The editor element for one pane. A plain function, not a component: `App` calls it while it
 * renders, so the element type, its `key` and its place in the tree are what they were when this
 * code lived in `App`, and no editor can remount because of the move.
 */
export function renderPaneWriter({
  entry,
  pane,
  project,
  current,
  editorEpoch,
  editorEpochRef,
  pendingContentChange,
  pointerInput,
  mutate,
  notifyUndo,
  extract,
  addAnnotation,
  callbacksFor,
  shortcuts,
  focusMode,
  proseCheck,
  setFocusMode,
  setProseCheck,
  resolveAsset,
  onInsertImage,
  footnoteNumbers,
  inlineCitations,
  peekNote,
  writerFootnotes,
  focusedEntryId,
  splitOn,
  splitToolbar,
  cardFits,
  openCard,
  setDestination,
  setFullResearch,
  setFocusFootnote,
  setFocusSource,
  setResearchEpoch,
  setResearchTab,
  reattachment,
  setReattachment,
  setNameDialog,
  setPageStatus,
  scroll,
  pausedHistory,
  paneStatus,
}: PaneWriterArgs) {
  const mountEpoch = editorEpoch;
  const handlers = makeWriterHandlers(
    { current, editorEpochRef, pendingContentChange, pointerInput, mutate, notifyUndo },
    { mountEpoch, projectId: project?.id ?? "", entryId: entry.id },
  );
  return project && (
    <Writer
      key={scroll ? project.id + ":scroll:" + editorEpoch : project.id + ":" + entry.id + ":" + editorEpoch}
      scroll={scroll}
      pausedHistory={pausedHistory}
      shortcuts={shortcuts}
      focusMode={focusMode}
      proseCheck={proseCheck}
      onToggleFocusMode={() => setFocusMode((value) => !value)}
      onToggleProseCheck={() => setProseCheck((value) => !value)}
      item={entry}
      resolveAsset={resolveAsset}
      onInsertImage={onInsertImage}
      documentSettings={project.documentSettings}
      templateId={project.templateId}
      layoutTraits={projectLayout(project)}
      footnoteNumbers={footnoteNumbers}
      inlineCitations={inlineCitations}
      peekNote={peekNote}
      footnotes={writerFootnotes()}
      onFootnoteTextChange={scroll ? undefined : handlers.onFootnoteTextChange}
      onFootnoteDelete={scroll ? undefined : handlers.onFootnoteDelete}
      onFootnote={(id) => {
        if (cardFits) {
          openCard(id);
          setDestination("research");
          return;
        }
        setFullResearch(true);
        setFocusFootnote(id);
        setFocusSource(undefined);
        setResearchEpoch((n) => n + 1);
        setResearchTab("sources");
        setDestination("research");
      }}
      layout={project.pageLayout}
      onDocumentSettingsChange={handlers.onDocumentSettingsChange}
      onLayoutChange={handlers.onLayoutChange}
      onEditorReady={scroll ? undefined : callbacksFor(entry.id).editor}
      onWriterCommands={callbacksFor(entry.id).writer}
      onSelectionChange={reattachment ? (editor) => {
        const { from, to, empty } = editor.state.selection;
        const hasText = !empty && !!editor.state.doc.textBetween(from, to, "\n");
        setReattachment((pending) => pending?.projectId === project.id && pending.entryId === entry.id
          ? { ...pending, selection: hasText ? { from, to } : null } : pending);
      } : undefined}
      onExtract={(editor) => { if (current.current?.id !== project.id) return; extract(editor); }}
      onLink={(value, apply) =>
        setNameDialog({
          title: value ? "Edit link" : "Add link",
          label: "Link address",
          value: value || "https://",
          action: (url) => {
            if (!/^https?:\/\//i.test(url))
              throw new Error(
                "Links must start with http:// or https://",
              );
            apply(url);
          },
        })
      }
      onEdit={scroll ? NO_EDIT : handlers.onEdit}
      onComment={() => addAnnotation("comment")}
      onPageStatus={scroll ? paneStatus : (s) =>
        setPageStatus((prev) =>
          prev[entry.id]?.current === s.current && prev[entry.id]?.total === s.total
            ? prev
            : { ...prev, [entry.id]: s },
        )
      }
      header={
        pane || scroll ? undefined : entry.origin ? (
          <p className="origin">
            Kept from “{entry.origin.sectionTitle}” --{" "}
            {formatDate(new Date(entry.origin.removedAt))}
          </p>
        ) : undefined
      }
      editorLabel={pane && pane.index > 0 ? `Writing editor, ${paneNames(pane.count)[pane.index]} pane` : undefined}
      showToolbar={!pane || entry.id === focusedEntryId}
      toolbarTarget={splitOn ? splitToolbar : undefined}
    />
  );
}
