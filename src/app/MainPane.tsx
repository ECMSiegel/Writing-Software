import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { Annotation, Entry, Project } from "../model";
import type { ResearchData, Source } from "../research/types";
import type { PaneContent, Split } from "../split";
import type { PaneName } from "./panes";
import type { ReaderPrefs } from "../settings/defs/reader";
import type { CitationPart } from "../research/citations";
import type { ApaFormatted } from "../research/apa/types";
import type { PeekNote } from "../research/NotePeek.tsx";
import type { BibliographyItem } from "../research/bibliography";
import type { CitationContext } from "../research/noteForms";
import type { RestorePatch } from "../organization/revisionDiff";
import { VersionPages } from "../history/VersionPages";
import { BibliographyPage } from "../research/BibliographyPage";
import { ContentsPage } from "../research/ContentsPage";
import { showBibliography } from "../research/showBibliography";
import type { useContents } from "./useContents";
import { CommentsPanel } from "../organization/CommentsPanel";
import { ReadView } from "./ReadView";
import { EditorArea } from "./EditorArea";
import type { ScrollProps } from "../editor/WriterShell";
import { defaultPageLayout } from "../editor/formatting";
import { exportSettings } from "../research/documentSettingsDefaults";
import { projectLayout } from "../layoutTraits";
import { listTitle } from "../research/citationStyle";
import { projectType } from "../page/headingLook";
import type { Mutate } from "./useProjectMutation";

export function MainPane({
  preview,
  previewName,
  previewAt,
  project,
  restoreVersion,
  restoreEntry,
  setPreview,
  destination,
  bibliography,
  contents,
  reader,
  setReader,
  mutate,
  addAnnotation,
  startReattachment,
  mode,
  citationContext,
  download,
  footnoteNumbers,
  inlineCitations,
  apa,
  openEntry,
  peekNote,
  resolveAsset,
  sections,
  setMode,
  item,
  changeSplit,
  closeSplitPane,
  finishReattachment,
  insertResearchNote,
  paneFooter,
  reattachment,
  renderWriter,
  scroll,
  resizePanes,
  setDestination,
  setReattachment,
  setSplitToolbar,
  split,
  splitOn,
  splitSources,
  add,
  onCommentJump,
  onResearchChange,
}: {
  preview: Project | null;
  previewName: string;
  previewAt: string | undefined;
  project: Project;
  restoreVersion: () => void;
  restoreEntry: (old: Entry, patch?: RestorePatch) => void;
  setPreview: Dispatch<SetStateAction<Project | null>>;
  destination: string;
  bibliography: BibliographyItem[];
  contents: ReturnType<typeof useContents>;
  reader: ReaderPrefs;
  setReader: (reader: ReaderPrefs) => void;
  mutate: Mutate;
  addAnnotation: () => void;
  startReattachment: (annotation: Annotation) => void;
  mode: "write" | "read";
  citationContext: CitationContext;
  download: (filename: string, data: string, type: string) => void;
  footnoteNumbers: Record<string, number>;
  inlineCitations: Record<string, CitationPart[]> | undefined;
  apa: ApaFormatted | undefined;
  openEntry: (id: string) => void;
  peekNote: PeekNote;
  resolveAsset: (assetId: string) => Promise<string | null>;
  sections: Entry[];
  setMode: Dispatch<SetStateAction<"write" | "read">>;
  item: Entry | undefined;
  changeSplit: (next: Split | null) => void;
  closeSplitPane: (index: number) => void;
  finishReattachment: () => void;
  insertResearchNote: (note: { kind: string; text: string; sourceId?: string; locator?: string }) => void;
  paneFooter: (entry: Entry, side: PaneName, first: boolean) => ReactNode;
  reattachment: {
    projectId: string;
    annotationId: string;
    entryId: string;
    entryRevision: number;
    selection: { from: number; to: number } | null;
  } | null;
  renderWriter: (entry: Entry, pane?: { index: number; count: number }, scroll?: ScrollProps) => ReactNode;
  /** SC-7: set only while "Scroll through sections" is on in the one writing pane. */
  scroll?: ScrollProps;
  resizePanes: (index: number, position: number) => void;
  setDestination: Dispatch<SetStateAction<string>>;
  setReattachment: (value: null) => void;
  setSplitToolbar: Dispatch<SetStateAction<HTMLElement | null>>;
  split: Split | null;
  splitOn: boolean;
  splitSources: (content: PaneContent) => Source | undefined;
  add: (kind: Entry["kind"]) => void;
  onCommentJump: (annotation: Annotation) => void;
  onResearchChange: (update: (research: ResearchData) => ResearchData, label: string) => void;
}) {
  return preview ? (
    <VersionPages
      version={preview}
      name={previewName}
      createdAt={previewAt}
      current={project}
      onRestore={() => restoreVersion()}
      onRestoreEntry={restoreEntry}
      onClose={() => setPreview(null)}
    />
  ) : destination === "bibliography" ? (
    <BibliographyPage
      items={bibliography}
      settings={project.documentSettings}
      type={projectType(project)}
      layout={project.pageLayout ?? { ...defaultPageLayout, mode: "pages" }}
      pageSettings={exportSettings(project.documentSettings)}
      templateId={project.templateId}
      traits={projectLayout(project)}
      title={listTitle(project.research)}
      revision={`${project.id}|${project.revision}`}
      onChange={(patch) =>
        mutate((p) => ({
          ...p,
          documentSettings: {
            ...p.documentSettings,
            ...patch,
          },
        }), undefined, { label: "Bibliography setting", undo: true })
      }
    />
  ) : destination === "contents" ? (
    <ContentsPage
      items={contents.items}
      tail={[
        // As a PDF prints them: the endnotes, then the list of sources.
        ...(exportSettings(project.documentSettings).notes === "end" && Object.keys(footnoteNumbers).length
          ? [{ id: "notes" as const, text: "Notes" }]
          : []),
        ...(showBibliography(project) ? [{ id: "bibliography" as const, text: listTitle(project.research) }] : []),
      ]}
      type={projectType(project)}
      layout={project.pageLayout ?? { ...defaultPageLayout, mode: "pages" }}
      pageSettings={exportSettings(project.documentSettings)}
      templateId={project.templateId}
      traits={projectLayout(project)}
      revision={`${project.id}|${project.revision}`}
      onGo={contents.goTo}
      onGoBibliography={() => setDestination("bibliography")}
      project={project}
      numbers={footnoteNumbers}
      inline={inlineCitations}
      peekNote={peekNote}
      resolveAsset={resolveAsset}
    />
  ) : destination === "comments" ? (
    <CommentsPanel
      project={project}
      onChange={(annotations) =>
        mutate((p) => ({ ...p, annotations }), undefined, { undo: false })
      }
      onAdd={() => addAnnotation()}
      onReattach={startReattachment}
      onJump={onCommentJump}
    />
  ) : mode === "read" ? (
    <ReadView
      bibliography={bibliography}
      citationContext={citationContext}
      download={download}
      footnoteNumbers={footnoteNumbers}
      inline={inlineCitations}
      apa={apa}
      openEntry={openEntry}
      peekNote={peekNote}
      project={project}
      reader={reader}
      resolveAsset={resolveAsset}
      sections={sections}
      setMode={setMode}
      setReader={setReader}
    />
  ) : item ? (
    <EditorArea
      changeSplit={changeSplit}
      closeSplitPane={closeSplitPane}
      finishReattachment={finishReattachment}
      item={item}
      onInsertQuote={insertResearchNote}
      onResearchChange={onResearchChange}
      paneFooter={paneFooter}
      project={project}
      reattachment={reattachment}
      renderWriter={renderWriter}
      scroll={scroll}
      resizePanes={resizePanes}
      setDestination={setDestination}
      setReattachment={setReattachment}
      setSplitToolbar={setSplitToolbar}
      split={split}
      splitOn={splitOn}
      splitSources={splitSources}
    />
  ) : (
    <div className="empty-editor">
      <h1>A little room to begin.</h1>
      <button className="primary" onClick={() => add("section")}>
        Create a section
      </button>
    </div>
  );
}
