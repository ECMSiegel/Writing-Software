import type { Dispatch, SetStateAction } from "react";
import type { Editor } from "@tiptap/react";
import { WriterShell as Writer, type ScrollProps } from "../editor/WriterShell";
import type { Entry, Project } from "../model";
import type { ShortcutOverrides } from "../shortcuts/store";
import type { WriterCommands } from "../actions/context";
import type { useCitations } from "./useCitations";
import { projectLayout } from "../layoutTraits";
import { paneNames } from "./panes";
import { formatDate } from "../dates";
import { makeWriterHandlers, type WriterBridge } from "./writerBridge";
import type { NameDialog } from "./ProjectDialogs";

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
  callbacksFor: (id: string) => { editor: (e: Editor | null) => void; writer: (c: WriterCommands | null) => void };
  // What the editor shows.
  shortcuts: ShortcutOverrides;
  focusMode: boolean;
  proseCheck: boolean;
  setFocusMode: (value: boolean | ((prev: boolean) => boolean)) => void;
  setProseCheck: (value: boolean | ((prev: boolean) => boolean)) => void;
  onInsertImage: (file: File) => Promise<{ assetId: string; alt: string; width: number; height: number } | null>;
  citationsIn: Citations["citationsIn"];
  focusedEntryId: string;
  splitOn: boolean;
  splitToolbar: HTMLElement | null;
  // Footnote clicks, link dialog, page status.
  cardFits: boolean;
  openCard: (footnoteId?: string) => void;
  setDestination: (destination: string) => void;
  setFullResearch: Dispatch<SetStateAction<boolean>>;
  setFocusFootnote: Dispatch<SetStateAction<string | undefined>>;
  setFocusSource: Dispatch<SetStateAction<string | undefined>>;
  setResearchEpoch: Dispatch<SetStateAction<number>>;
  setResearchTab: Dispatch<SetStateAction<"sources" | "notes">>;
  setNameDialog: Dispatch<SetStateAction<NameDialog | null>>;
  setPageStatus: Dispatch<SetStateAction<Record<string, { current: number; total: number }>>>;
  /** "Scroll through sections" is on in this pane (`entry` is the caret's section); its bindings carry the section writes. */
  scroll?: ScrollProps;
  pausedHistory?: ScrollProps["history"];
};

/** In the mode the shell's own section writes are unused: each body writes through its mount's binding. */
const NO_EDIT = () => {};

/**
 * The editor element for one pane. A plain function, not a component: as a component it would change the element
 * tree and remount the editor.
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
  callbacksFor,
  shortcuts,
  focusMode,
  proseCheck,
  setFocusMode,
  setProseCheck,
  onInsertImage,
  citationsIn,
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
  setNameDialog,
  setPageStatus,
  scroll,
  pausedHistory,
}: PaneWriterArgs) {
  const handlers = makeWriterHandlers(
    { current, editorEpochRef, pendingContentChange, pointerInput, mutate, notifyUndo },
    { mountEpoch: editorEpoch, projectId: project?.id ?? "", entryId: entry.id },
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
      onInsertImage={onInsertImage}
      documentSettings={project.documentSettings}
      templateId={project.templateId}
      layoutTraits={projectLayout(project)}
      {...citationsIn(entry)}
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
      onExtract={(editor) => { if (current.current?.id !== project.id) return; extract(editor); }}
      onLink={(value, apply) =>
        setNameDialog({
          title: value ? "Edit link" : "Add link",
          label: "Link address",
          value: value || "https://",
          action: (url) => {
            // Something after the scheme too: the box opens holding a bare "https://".
            if (!/^https?:\/\/[^\s/?#]/i.test(url))
              throw new Error(
                "Links must start with http:// or https://",
              );
            apply(url);
          },
        })
      }
      onEdit={scroll ? NO_EDIT : handlers.onEdit}
      onPageStatus={scroll ? undefined : (s) =>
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
